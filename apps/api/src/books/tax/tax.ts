/** Company tax settings, VAT / sales tax codes, exchange rates and the tax summary. */
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit.service';
import { CurrentUser } from '../../common/guards';
import { RequirePermissions, RequireProduct } from '../../common/auth.types';
import type { AuthUser } from '../../common/auth.types';
import { LedgerService } from '../ledger.service';
import { REGIMES } from './engine';
import { primaryEntity } from './entity';

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
/** Amounts are kept in hundredths, so only currencies with two decimals can be used. */
export const twoDecimals = (currency: string) =>
  (Intl as any).supportedValuesOf('currency').includes(currency) && new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits === 2;

export class EntityDto {
  @IsString() @Length(1, 120) name: string;
  @Matches(/^[A-Z]{2}$/, { message: 'country must be a 2-letter code' }) country: string;
  @IsIn(REGIMES as unknown as string[]) taxRegime: string;
  @Matches(/^[A-Z]{3}$/, { message: 'baseCurrency must be a 3-letter code' }) baseCurrency: string;
  @IsOptional() @IsString() @Length(1, 40) taxNumber?: string;
  @IsOptional() @IsString() @Length(1, 10) regionCode?: string;
}
export class ComponentDto {
  @IsString() @Length(1, 40) name: string;
  @IsInt() @Min(0) @Max(10000) rateBps: number;
}
export class TaxCodeDto {
  @Matches(/^[A-Z0-9_-]{1,20}$/, { message: 'code must be 1-20 capital letters, digits, - or _' }) code: string;
  @IsString() @Length(1, 80) name: string;
  /** Hundredths of a percent: 2000 is 20%. */
  @IsInt() @Min(0) @Max(10000) rateBps: number;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => ComponentDto) components?: ComponentDto[];
  @IsDateString() effectiveFrom: string;
}
export class TaxCodePatchDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class RateDto {
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a 3-letter code' }) currency: string;
  @IsDateString() rateDate: string;
  /** Base currency per one unit of the currency. */
  @IsNumber({ maxDecimalPlaces: 6 }) @Min(0.000001) @Max(100000) rate: number;
  @IsOptional() @IsString() @Length(1, 60) source?: string;
}
export class TaxListQ {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
export class TaxRangeQ {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

@Injectable()
export class BooksTaxService {
  constructor(private prisma: PrismaService, private audit: AuditService, private ledger: LedgerService) {}
  private log(u: AuthUser, action: string, entityId: string, metadata?: any) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `books.${action}`, entity: 'books', entityId, metadata });
  }
  /** Changing the tax system or base currency would make existing amounts mean something else. */
  private async used(org: string) {
    const where = { organizationId: org };
    const n = await Promise.all([this.prisma.booksInvoice.count({ where }), this.prisma.booksBill.count({ where }), this.prisma.booksJournalEntry.count({ where }), this.prisma.crmQuote.count({ where })]);
    return n.some((x) => x > 0);
  }

  async entity(u: AuthUser) {
    const e = await primaryEntity(this.prisma, u.organizationId);
    const o = await this.prisma.organization.findUniqueOrThrow({ where: { id: u.organizationId }, select: { gstin: true, stateCode: true } });
    const gst = e.taxRegime === 'IN_GST';
    return { id: e.id, name: e.name, country: e.country, baseCurrency: e.baseCurrency, taxRegime: e.taxRegime,
      taxNumber: gst ? o.gstin : e.taxNumber, regionCode: gst ? (o.stateCode ?? o.gstin?.slice(0, 2) ?? null) : e.regionCode, locked: await this.used(u.organizationId) };
  }

  async saveEntity(u: AuthUser, b: EntityDto) {
    const cur = await primaryEntity(this.prisma, u.organizationId);
    if (b.taxRegime === 'IN_GST') {
      if (b.country !== 'IN' || b.baseCurrency !== 'INR') throw new BadRequestException('Indian GST companies keep their books in INR with country IN');
      if (b.taxNumber || b.regionCode) throw new BadRequestException('Set the GSTIN and state under Admin → Organization');
    } else if (!twoDecimals(b.baseCurrency)) throw new BadRequestException('The base currency must be a currency with two decimal places');
    if ((b.taxRegime !== cur.taxRegime || b.baseCurrency !== cur.baseCurrency) && (await this.used(u.organizationId)))
      throw new ConflictException('The tax system and base currency cannot change once documents or journal entries exist');
    const gst = b.taxRegime === 'IN_GST';
    await this.prisma.booksLegalEntity.update({ where: { id: cur.id }, data: { name: b.name, country: b.country, taxRegime: b.taxRegime, baseCurrency: b.baseCurrency, taxNumber: gst ? null : (b.taxNumber ?? null), regionCode: gst ? null : (b.regionCode ?? null) } });
    if (!gst) await this.ledger.ensureTaxAccounts(u.organizationId);
    await this.log(u, 'entity.updated', cur.id, { from: { taxRegime: cur.taxRegime, baseCurrency: cur.baseCurrency }, to: { taxRegime: b.taxRegime, baseCurrency: b.baseCurrency } });
    return this.entity(u);
  }

  async codes(u: AuthUser, q: TaxListQ) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const where: any = { organizationId: u.organizationId };
    if (q.q) where.OR = [{ code: { contains: q.q, mode: 'insensitive' } }, { name: { contains: q.q, mode: 'insensitive' } }];
    const [total, items] = await Promise.all([this.prisma.booksTaxCode.count({ where }), this.prisma.booksTaxCode.findMany({ where, orderBy: [{ code: 'asc' }, { effectiveFrom: 'desc' }], skip: (page - 1) * pageSize, take: pageSize })]);
    return { total, page, pageSize, items };
  }
  /** A change of rate is a new row with its own start date, so documents dated earlier keep the old rate. */
  async addCode(u: AuthUser, b: TaxCodeDto) {
    const e = await primaryEntity(this.prisma, u.organizationId);
    if (e.taxRegime === 'IN_GST') throw new BadRequestException('Tax codes are for VAT and sales tax companies; GST uses the rate on each line');
    const components = b.components ?? [];
    if (components.length && components.reduce((s, c) => s + c.rateBps, 0) !== b.rateBps) throw new BadRequestException('The components must add up to the rate of the code');
    try {
      const row = await this.prisma.booksTaxCode.create({ data: { organizationId: u.organizationId, legalEntityId: e.id, code: b.code, name: b.name, rateBps: b.rateBps, components: components.map((c) => ({ name: c.name, rateBps: c.rateBps })), effectiveFrom: day(b.effectiveFrom) } });
      await this.log(u, 'taxcode.created', row.id, { code: row.code, rateBps: row.rateBps }); return row;
    } catch (err: any) { if (err.code === 'P2002') throw new ConflictException('This code already has a rate starting on that date'); throw err; }
  }
  async patchCode(u: AuthUser, id: string, b: TaxCodePatchDto) {
    const r = await this.prisma.booksTaxCode.updateMany({ where: { id, organizationId: u.organizationId }, data: { name: b.name ?? undefined, isActive: b.isActive ?? undefined } });
    if (!r.count) throw new NotFoundException('Tax code not found');
    await this.log(u, 'taxcode.updated', id, { ...b });
    return this.prisma.booksTaxCode.findFirstOrThrow({ where: { id, organizationId: u.organizationId } });
  }

  async rates(u: AuthUser, q: TaxListQ) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const where: any = { organizationId: u.organizationId };
    if (q.q) where.currency = { contains: q.q.toUpperCase() };
    const [total, items] = await Promise.all([this.prisma.booksExchangeRate.count({ where }), this.prisma.booksExchangeRate.findMany({ where, orderBy: [{ rateDate: 'desc' }, { currency: 'asc' }], skip: (page - 1) * pageSize, take: pageSize })]);
    return { total, page, pageSize, items: items.map((r) => ({ ...r, rate: Number(r.rate) })) };
  }
  /** One rate per currency per day: entering it again replaces it. Documents already saved keep their own rate. */
  async saveRate(u: AuthUser, b: RateDto) {
    const e = await primaryEntity(this.prisma, u.organizationId);
    if (b.currency === e.baseCurrency) throw new BadRequestException('A rate is for a currency other than the base currency');
    if (!twoDecimals(b.currency)) throw new BadRequestException('Only currencies with two decimal places are supported');
    const rateDate = day(b.rateDate), data = { rate: b.rate, source: b.source ?? 'MANUAL', createdById: u.id };
    const row = await this.prisma.booksExchangeRate.upsert({ where: { legalEntityId_currency_rateDate: { legalEntityId: e.id, currency: b.currency, rateDate } }, update: data, create: { ...data, organizationId: u.organizationId, legalEntityId: e.id, currency: b.currency, rateDate } });
    await this.log(u, 'rate.saved', row.id, { currency: b.currency, rateDate: b.rateDate, rate: b.rate });
    return { ...row, rate: Number(row.rate) };
  }
  async removeRate(u: AuthUser, id: string) {
    const r = await this.prisma.booksExchangeRate.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!r.count) throw new NotFoundException('Rate not found');
    await this.log(u, 'rate.deleted', id); return { deleted: true };
  }

  /** Output and input tax of a VAT or sales tax company, from the ledger. A working list, not a return. */
  async summary(u: AuthUser, from?: string, to?: string) {
    const e = await primaryEntity(this.prisma, u.organizationId);
    if (e.taxRegime === 'IN_GST') throw new BadRequestException('GST companies use the GST summary and GSTR-3B reports');
    const now = new Date();
    const start = from ? day(from) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const end = to ? day(to) : new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    const lines = await this.prisma.booksJournalLine.findMany({
      where: { entry: { organizationId: u.organizationId, date: { gte: start, lte: end } }, account: { organizationId: u.organizationId, systemKey: { in: ['TAX_OUT', 'TAX_IN'] } } },
      select: { debitPaise: true, creditPaise: true, account: { select: { systemKey: true } } },
    });
    let output = 0n, input = 0n;
    for (const l of lines) if (l.account.systemKey === 'TAX_OUT') output += l.creditPaise - l.debitPaise; else input += l.debitPaise - l.creditPaise;
    return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10), currency: e.baseCurrency, taxRegime: e.taxRegime,
      outputPaise: Number(output), inputPaise: Number(input), netPaise: Number(output - input),
      note: 'A working summary for your accountant, not a tax return. Needs accountant review.' };
  }
}

const R = RequirePermissions('books.read'), A = RequirePermissions('books.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('books') @ApiBearerAuth() @RequireProduct('books')
@Controller('books')
export class BooksTaxController {
  constructor(private s: BooksTaxService) {}
  @Get('entity') @R entity(@CurrentUser() u: AuthUser) { return this.s.entity(u); }
  @Put('entity') @A save(@CurrentUser() u: AuthUser, @Body() b: EntityDto) { return this.s.saveEntity(u, b); }
  @Get('tax-codes') @R codes(@CurrentUser() u: AuthUser, @Query() q: TaxListQ) { return this.s.codes(u, q); }
  @Post('tax-codes') @A addCode(@CurrentUser() u: AuthUser, @Body() b: TaxCodeDto) { return this.s.addCode(u, b); }
  @Patch('tax-codes/:id') @A patchCode(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: TaxCodePatchDto) { return this.s.patchCode(u, id, b); }
  @Get('exchange-rates') @R rates(@CurrentUser() u: AuthUser, @Query() q: TaxListQ) { return this.s.rates(u, q); }
  @Post('exchange-rates') @A saveRate(@CurrentUser() u: AuthUser, @Body() b: RateDto) { return this.s.saveRate(u, b); }
  @Delete('exchange-rates/:id') @A removeRate(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeRate(u, id); }
  @Get('reports/tax-summary') @R summary(@CurrentUser() u: AuthUser, @Query() q: TaxRangeQ) { return this.s.summary(u, q.from, q.to); }
}
