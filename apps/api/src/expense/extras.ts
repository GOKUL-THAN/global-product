import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { LedgerService } from '../books/ledger.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { CATEGORIES } from './expense.dto';

export class PolicyDto {
  @IsIn(CATEGORIES) category: string;
  /** Largest amount one line may claim; leave out for no limit. */
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) maxPaise?: number;
  /** For MILEAGE: rupees (in paise) paid per kilometre. */
  @IsOptional() @IsInt() @Min(1) @Max(100_000) ratePaisePerKm?: number;
}
export class AdvanceDto {
  @IsUUID() userId: string;
  @IsInt() @Min(1) @Max(1_000_000_000_00) amountPaise: number;
  @IsDateString() date: string;
  @IsUUID() paidFromId: string;
  @IsOptional() @IsString() @Length(1, 200) note?: string;
}

@Injectable()
export class ExpenseExtrasService {
  constructor(private prisma: PrismaService, private audit: AuditService, private ledger: LedgerService) {}

  policies(u: AuthUser) { return this.prisma.expPolicy.findMany({ where: { organizationId: u.organizationId }, orderBy: { category: 'asc' } }); }
  async setPolicy(u: AuthUser, b: PolicyDto) {
    const data = { maxPaise: b.maxPaise === undefined ? null : BigInt(b.maxPaise), ratePaisePerKm: b.ratePaisePerKm === undefined ? null : BigInt(b.ratePaisePerKm) };
    const p = await this.prisma.expPolicy.upsert({ where: { organizationId_category: { organizationId: u.organizationId, category: b.category } }, create: { organizationId: u.organizationId, category: b.category, ...data }, update: data });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'expense.policy.saved', metadata: { ...b } });
    return p;
  }
  private async named<T extends { userId: string }>(rows: T[]) {
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, fullName: true } });
    return rows.map((r) => ({ ...r, person: users.find((x) => x.id === r.userId)?.fullName }));
  }
  async advances(u: AuthUser) {
    return this.named(await this.prisma.expAdvance.findMany({ where: { organizationId: u.organizationId, ...(u.permissions.has('books.admin') || u.permissions.has('expense.admin') ? {} : { userId: u.id }) }, orderBy: { createdAt: 'desc' }, take: 500 }));
  }
  /** Who an advance can be given to. */
  async people(u: AuthUser) {
    if (!u.permissions.has('books.admin')) throw new ForbiddenException('Recording an advance needs Books admin access');
    const rows = await this.prisma.organizationUser.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE' }, select: { userId: true, user: { select: { fullName: true } } }, take: 1000 });
    return rows.map((r) => ({ id: r.userId, name: r.user.fullName }));
  }
  /** Money given ahead of spending: held as an asset until claims use it up. */
  async addAdvance(u: AuthUser, b: AdvanceDto) {
    if (!u.permissions.has('books.admin')) throw new ForbiddenException('Recording an advance needs Books admin access');
    if (!(await this.prisma.organizationUser.findFirst({ where: { organizationId: u.organizationId, userId: b.userId, status: 'ACTIVE' } }))) throw new BadRequestException('That person is not an active member');
    await this.ledger.ensureChart(u.organizationId);
    const from = await this.prisma.booksAccount.findFirst({ where: { id: b.paidFromId, organizationId: u.organizationId, type: 'ASSET', isActive: true, OR: [{ systemKey: null }, { systemKey: { in: ['BANK', 'CASH'] } }] } });
    if (!from) throw new BadRequestException('paidFromId must be a bank or cash account');
    const date = new Date(`${b.date.slice(0, 10)}T00:00:00.000Z`);
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.expAdvance.create({ data: { organizationId: u.organizationId, userId: b.userId, amountPaise: BigInt(b.amountPaise), outstandingPaise: BigInt(b.amountPaise), date, paidFromId: from.id, note: b.note } });
      const je = await this.ledger.post(tx, u.organizationId, { date, memo: `Expense advance${b.note ? ` – ${b.note}` : ''}`, source: 'EXPENSE_ADVANCE', sourceId: a.id, userId: u.id,
        lines: [{ accountId: await this.ledger.sys(tx, u.organizationId, 'EMP_ADVANCE'), debit: a.amountPaise }, { accountId: from.id, credit: a.amountPaise }] });
      return tx.expAdvance.update({ where: { id: a.id }, data: { journalEntryId: je.id } });
    });
  }
}

const R = RequirePermissions('expense.read'), A = RequirePermissions('expense.admin');
@ApiTags('expense') @ApiBearerAuth() @RequireProduct('expense')
@Controller('expense')
export class ExpenseExtrasController {
  constructor(private s: ExpenseExtrasService) {}
  @Get('policies') @R policies(@CurrentUser() u: AuthUser) { return this.s.policies(u); }
  @Put('policies') @A set(@CurrentUser() u: AuthUser, @Body() b: PolicyDto) { return this.s.setPolicy(u, b); }
  @Get('advance-people') @R people(@CurrentUser() u: AuthUser) { return this.s.people(u); }
  @Get('advances') @R advances(@CurrentUser() u: AuthUser) { return this.s.advances(u); }
  @Post('advances') @R add(@CurrentUser() u: AuthUser, @Body() b: AdvanceDto) { return this.s.addAdvance(u, b); }
}
