import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { orgDay } from '../common/time';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { LedgerService } from './ledger.service';
import { nextCode } from '../common/sequence';

export class AssetDto {
  @IsString() @Length(2, 120) name: string;
  @IsInt() @Min(100) @Max(1_000_000_000_000) costPaise: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000_000) salvagePaise?: number;
  @IsIn(['STRAIGHT_LINE', 'WRITTEN_DOWN']) method: string;
  @IsInt() @Min(1) @Max(600) usefulLifeMonths: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) annualRatePct?: number;
  @IsDateString() acquiredOn: string;
  /** Bank or cash account that paid for it; omit when the purchase is already in the books (e.g. through a bill). */
  @IsOptional() @IsUUID() paidFromId?: string;
}
export class DepreciateDto { @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must be YYYY-MM' }) month: string; }
export class DisposeDto {
  @IsDateString() date: string;
  @IsInt() @Min(0) @Max(1_000_000_000_000) proceedsPaise: number;
  @IsOptional() @IsUUID() receivedInId?: string;
}

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
const monthEnd = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0));

/** One month's charge. Never takes the book value below salvage. */
export function monthlyDepreciation(a: { costPaise: bigint; salvagePaise: bigint; accumulatedPaise: bigint; method: string; usefulLifeMonths: number; annualRatePct: number | null }) {
  const room = a.costPaise - a.salvagePaise - a.accumulatedPaise;
  if (room <= 0n) return 0n;
  let charge = a.method === 'WRITTEN_DOWN'
    ? (a.costPaise - a.accumulatedPaise) * BigInt(a.annualRatePct ?? 0) / 1200n
    : (a.costPaise - a.salvagePaise) / BigInt(a.usefulLifeMonths);
  // Rounding leftovers go into the last month.
  if (a.method === 'STRAIGHT_LINE' && room - charge < BigInt(a.usefulLifeMonths)) charge = room;
  return charge > room ? room : charge;
}

@Injectable()
export class AssetsService {
  constructor(private prisma: PrismaService, private ledger: LedgerService, private audit: AuditService) {}

  list(u: AuthUser) { return this.prisma.booksAsset.findMany({ where: { organizationId: u.organizationId }, orderBy: { code: 'asc' }, take: 500 }); }

  private async cashAccount(org: string, id: string) {
    const a = await this.prisma.booksAccount.findFirst({ where: { id, organizationId: org, type: 'ASSET', isActive: true, OR: [{ systemKey: null }, { systemKey: { in: ['BANK', 'CASH'] } }] } });
    if (!a) throw new BadRequestException('Choose an active bank or cash account');
    return a;
  }

  async create(u: AuthUser, b: AssetDto) {
    if ((b.salvagePaise ?? 0) >= b.costPaise) throw new BadRequestException('Salvage value must be below the cost');
    if (b.method === 'WRITTEN_DOWN' && !b.annualRatePct) throw new BadRequestException('Written-down value depreciation needs an annual rate');
    await this.ledger.ensureChart(u.organizationId);
    if (b.paidFromId) await this.cashAccount(u.organizationId, b.paidFromId);
    const asset = await this.prisma.$transaction(async (tx) => {
      const a = await tx.booksAsset.create({ data: {
        organizationId: u.organizationId, code: await nextCode(tx, u.organizationId, 'FA'), name: b.name, costPaise: BigInt(b.costPaise), salvagePaise: BigInt(b.salvagePaise ?? 0),
        method: b.method, usefulLifeMonths: b.usefulLifeMonths, annualRatePct: b.annualRatePct, acquiredOn: day(b.acquiredOn),
      } });
      if (b.paidFromId) await this.ledger.post(tx, u.organizationId, { date: day(b.acquiredOn), memo: `Asset ${a.code} ${a.name}`, source: 'ASSET', sourceId: a.id, userId: u.id,
        lines: [{ accountId: await this.ledger.sys(tx, u.organizationId, 'FIXED_ASSETS'), debit: a.costPaise }, { accountId: b.paidFromId, credit: a.costPaise }] });
      return a;
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'books.asset.created', entity: 'books', entityId: asset.id });
    return asset;
  }

  /** Charges one month for every asset that has not had that month yet. Months must be run in order per asset. */
  async depreciate(u: AuthUser, month: string) {
    await this.ledger.ensureChart(u.organizationId);
    const end = monthEnd(month);
    if (month > (await orgDay(this.prisma, u.organizationId)).slice(0, 7)) throw new BadRequestException('Cannot depreciate a future month');
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'dep:' + u.organizationId}))`;
      const assets = await tx.booksAsset.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE', acquiredOn: { lte: end }, OR: [{ lastMonth: null }, { lastMonth: { lt: month } }] } });
      let total = 0n; const charged: { id: string; amount: bigint }[] = [];
      for (const a of assets) { const amount = monthlyDepreciation(a); if (amount > 0n) { charged.push({ id: a.id, amount }); total += amount; } }
      if (!total) return { assets: 0, totalPaise: 0 };
      await this.ledger.post(tx, u.organizationId, { date: end, memo: `Depreciation ${month}`, source: 'DEPRECIATION', userId: u.id, lines: [
        { accountId: await this.ledger.sys(tx, u.organizationId, 'DEP_EXP'), debit: total }, { accountId: await this.ledger.sys(tx, u.organizationId, 'ACC_DEP'), credit: total }] });
      for (const c of charged) await tx.booksAsset.update({ where: { id: c.id }, data: { accumulatedPaise: { increment: c.amount }, lastMonth: month } });
      return { assets: charged.length, totalPaise: Number(total) };
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'books.asset.depreciated', entity: 'books', metadata: { month, ...result } });
    return result;
  }

  async dispose(u: AuthUser, id: string, b: DisposeDto) {
    await this.ledger.ensureChart(u.organizationId);
    if (b.proceedsPaise > 0) { if (!b.receivedInId) throw new BadRequestException('Choose the account that received the money'); await this.cashAccount(u.organizationId, b.receivedInId); }
    const done = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.booksAsset.updateMany({ where: { id, organizationId: u.organizationId, status: 'ACTIVE' }, data: { status: 'DISPOSED', disposedOn: day(b.date), disposalPaise: BigInt(b.proceedsPaise) } });
      const a = await tx.booksAsset.findFirst({ where: { id, organizationId: u.organizationId } });
      if (!a) throw new NotFoundException('Asset not found');
      if (!claim.count) throw new ConflictException('This asset was already disposed of');
      const L = (k: string) => this.ledger.sys(tx, u.organizationId, k);
      const proceeds = BigInt(b.proceedsPaise), book = a.costPaise - a.accumulatedPaise, diff = proceeds - book;
      await this.ledger.post(tx, u.organizationId, { date: day(b.date), memo: `Disposal of ${a.code} ${a.name}`, source: 'ASSET_DISPOSAL', sourceId: a.id, userId: u.id, lines: [
        { accountId: await L('ACC_DEP'), debit: a.accumulatedPaise }, ...(proceeds ? [{ accountId: b.receivedInId!, debit: proceeds }] : []),
        ...(diff < 0n ? [{ accountId: await L('ASSET_GAIN'), debit: -diff }] : diff > 0n ? [{ accountId: await L('ASSET_GAIN'), credit: diff }] : []),
        { accountId: await L('FIXED_ASSETS'), credit: a.costPaise }] });
      return { ...a, gainPaise: Number(diff) };
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'books.asset.disposed', entity: 'books', entityId: id });
    return done;
  }
}

const R = RequirePermissions('books.read'), A = RequirePermissions('books.admin');

@ApiTags('books') @ApiBearerAuth() @RequireProduct('books')
@Controller('books/assets')
export class AssetsController {
  constructor(private s: AssetsService) {}
  @Get() @R list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post() @A create(@CurrentUser() u: AuthUser, @Body() b: AssetDto) { return this.s.create(u, b); }
  @Post('depreciate') @A @HttpCode(200) run(@CurrentUser() u: AuthUser, @Body() b: DepreciateDto) { return this.s.depreciate(u, b.month); }
  @Post(':id/dispose') @A @HttpCode(200) dispose(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: DisposeDto) { return this.s.dispose(u, id, b); }
}
