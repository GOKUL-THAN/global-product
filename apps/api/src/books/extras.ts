import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';
import { orgDate, orgDay } from '../common/time';
import { LedgerService, Tx } from './ledger.service';
import { ReportsService } from './reports.service';
import { primaryEntity, requireGst } from './tax/entity';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
const iso = (t: Date) => t.toISOString().slice(0, 10);
const PAISE = 1_000_000_000_00;

export class AdvanceDto {
  @IsUUID() customerId: string;
  @IsUUID() accountId: string;
  @IsInt() @Min(1) @Max(PAISE) amountPaise: number;
  @IsDateString() date: string;
  @IsOptional() @IsString() @Length(1, 80) reference?: string;
}
export class ApplyCreditDto {
  @IsUUID() invoiceId: string;
  @IsInt() @Min(1) @Max(PAISE) amountPaise: number;
  @IsDateString() date: string;
}
export class RefundDto {
  @IsUUID() accountId: string;
  @IsInt() @Min(1) @Max(PAISE) amountPaise: number;
  @IsDateString() date: string;
  @IsOptional() @IsString() @Length(1, 80) reference?: string;
}
export class SplitMatchDto { @IsArray() @ArrayMinSize(2) @ArrayMaxSize(50) @IsUUID('all', { each: true }) journalLineIds: string[] }
export class SignOffDto {
  @IsUUID() accountId: string;
  @Matches(DATE, { message: 'statementDate must be YYYY-MM-DD' }) statementDate: string;
  @IsInt() @Min(-PAISE) @Max(PAISE) statementBalancePaise: number;
  @IsOptional() @IsString() @Length(1, 300) note?: string;
}
export class PeriodQ {
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
  @IsOptional() @IsString() @Length(1, 400) orgs?: string;
  @IsOptional() @IsUUID() accountId?: string;
}

/** Customer advances and refunds, split and signed-off bank reconciliation, GSTR-3B working and consolidation. */
@Injectable()
export class BooksMoreService {
  constructor(private prisma: PrismaService, private ledger: LedgerService, private audit: AuditService, private access: AccessService, private reports: ReportsService) {}
  private log(u: AuthUser, action: string, entityId?: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `books.${action}`, entity: 'books', entityId, metadata }); }

  private async moneyAccount(org: string, id: string) {
    const a = await this.prisma.booksAccount.findFirst({ where: { id, organizationId: org, type: 'ASSET', isActive: true, OR: [{ systemKey: null }, { systemKey: { in: ['BANK', 'CASH'] } }] } });
    if (!a) throw new BadRequestException('accountId must be an active bank or cash account');
    return a;
  }

  // ───────── customer credit ─────────
  async credits(u: AuthUser) {
    const rows = await this.prisma.booksCredit.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, take: 500 });
    const parties = await this.prisma.booksParty.findMany({ where: { id: { in: rows.map((r) => r.partyId) } }, select: { id: true, name: true } });
    return { items: rows.map((r) => ({ ...r, customer: parties.find((p) => p.id === r.partyId)?.name, availablePaise: r.voided ? 0n : r.amountPaise - r.usedPaise - r.refundedPaise })) };
  }
  /** Money received before there is an invoice to set it against. */
  async advance(u: AuthUser, b: AdvanceDto) {
    await this.ledger.ensureChart(u.organizationId);
    const account = await this.moneyAccount(u.organizationId, b.accountId);
    const customer = await this.prisma.booksParty.findFirst({ where: { id: b.customerId, organizationId: u.organizationId, kind: 'CUSTOMER', deletedAt: null } });
    if (!customer) throw new BadRequestException('customer not found');
    const made = await this.prisma.$transaction(async (tx) => {
      const amount = BigInt(b.amountPaise);
      const je = await this.ledger.post(tx, u.organizationId, { date: day(b.date), memo: `Advance from ${customer.name}`, source: 'ADVANCE', userId: u.id,
        lines: [{ accountId: account.id, debit: amount }, { accountId: await this.ledger.sys(tx, u.organizationId, 'CUST_ADV'), credit: amount, partyId: customer.id }] });
      return tx.booksCredit.create({ data: { organizationId: u.organizationId, partyId: customer.id, kind: 'ADVANCE', amountPaise: amount, date: day(b.date), reference: b.reference, journalEntryId: je.id, createdById: u.id } });
    });
    await this.log(u, 'advance.received', made.id, { amountPaise: b.amountPaise });
    return made;
  }
  /** Reserves part of a credit; fails rather than letting it be spent twice. */
  private async take(tx: Tx, org: string, id: string, column: 'usedPaise' | 'refundedPaise', amount: bigint) {
    await tx.$queryRaw`SELECT id FROM books_credits WHERE id = ${id}::uuid FOR UPDATE`;
    const c = await tx.booksCredit.findFirst({ where: { id, organizationId: org, voided: false } });
    if (!c) throw new NotFoundException('Credit not found');
    if (c.amountPaise - c.usedPaise - c.refundedPaise < amount) throw new ConflictException('More than the unused credit');
    await tx.booksCredit.update({ where: { id }, data: { [column]: c[column] + amount } });
    return c;
  }
  async apply(u: AuthUser, id: string, b: ApplyCreditDto) {
    await this.ledger.ensureChart(u.organizationId);
    const org = u.organizationId, amount = BigInt(b.amountPaise);
    await this.prisma.$transaction(async (tx) => {
      const c = await this.take(tx, org, id, 'usedPaise', amount);
      const inv = await tx.booksInvoice.findFirst({ where: { id: b.invoiceId, organizationId: org, customerId: c.partyId } });
      if (!inv) throw new BadRequestException('Choose an invoice of the same customer');
      if (inv.currency !== (await primaryEntity(tx, u.organizationId)).baseCurrency) throw new ConflictException('Credit can only be applied to invoices in the base currency');
      const n = await tx.$executeRaw`UPDATE books_invoices SET "paidPaise" = "paidPaise" + ${amount}::bigint, status = CASE WHEN "paidPaise" + "creditedPaise" + ${amount}::bigint = "totalPaise" THEN 'PAID' ELSE 'PARTIAL' END, "updatedAt" = timezone('utc', now())
        WHERE id = ${inv.id}::uuid AND status IN ('SENT','PARTIAL') AND "totalPaise" - "paidPaise" - "creditedPaise" >= ${amount}::bigint`;
      if (!n) throw new ConflictException('More than the invoice still owes, or the invoice is not open');
      const advances = await this.ledger.sys(tx, org, 'CUST_ADV');
      const je = await this.ledger.post(tx, org, { date: day(b.date), memo: `Credit applied to ${inv.number}`, source: 'CREDIT_APPLIED', sourceId: inv.id, userId: u.id,
        lines: [{ accountId: advances, debit: amount, partyId: c.partyId }, { accountId: await this.ledger.sys(tx, org, 'AR'), credit: amount, partyId: c.partyId }] });
      await tx.booksPayment.create({ data: { organizationId: org, kind: 'RECEIVED', invoiceId: inv.id, amountPaise: amount, date: day(b.date), method: 'CREDIT', reference: c.reference, accountId: advances, journalEntryId: je.id } });
    });
    await this.log(u, 'credit.applied', id, { invoiceId: b.invoiceId, amountPaise: b.amountPaise });
    return { applied: true };
  }
  async refund(u: AuthUser, id: string, b: RefundDto) {
    await this.ledger.ensureChart(u.organizationId);
    const org = u.organizationId, amount = BigInt(b.amountPaise);
    const account = await this.moneyAccount(org, b.accountId);
    await this.prisma.$transaction(async (tx) => {
      const c = await this.take(tx, org, id, 'refundedPaise', amount);
      await this.ledger.post(tx, org, { date: day(b.date), memo: `Refund to customer${b.reference ? ` (${b.reference})` : ''}`, source: 'REFUND', sourceId: id, userId: u.id,
        lines: [{ accountId: await this.ledger.sys(tx, org, 'CUST_ADV'), debit: amount, partyId: c.partyId }, { accountId: account.id, credit: amount }] });
    });
    await this.log(u, 'credit.refunded', id, { amountPaise: b.amountPaise });
    return { refunded: true };
  }

  // ───────── split matching ─────────
  async splitMatch(u: AuthUser, bankLineId: string, b: SplitMatchDto) {
    const org = u.organizationId, ids = [...new Set(b.journalLineIds)];
    if (ids.length !== b.journalLineIds.length) throw new BadRequestException('Choose each ledger line once');
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'recon' + org}))`;
      const line = await tx.booksBankLine.findFirst({ where: { id: bankLineId, organizationId: org } });
      if (!line) throw new NotFoundException('Statement line not found');
      if (line.matchedLineId) throw new ConflictException('Statement line is already matched');
      const rows = await tx.booksJournalLine.findMany({ where: { id: { in: ids }, accountId: line.accountId, entry: { organizationId: org } } });
      if (rows.length !== ids.length) throw new BadRequestException('Every ledger line must be on this bank account');
      const net = rows.reduce((s, r) => s + r.debitPaise - r.creditPaise, 0n);
      if (net !== line.amountPaise) throw new BadRequestException(`The chosen lines add up to ${net}, the statement line is ${line.amountPaise}`);
      const taken = (await tx.booksBankLine.count({ where: { matchedLineId: { in: ids } } })) + (await tx.booksBankSplit.count({ where: { journalLineId: { in: ids } } }));
      if (taken) throw new ConflictException('One of those ledger lines is already matched');
      await tx.booksBankLine.update({ where: { id: line.id }, data: { matchedLineId: ids[0], matchedAt: new Date(), matchedById: u.id } });
      await tx.booksBankSplit.createMany({ data: ids.slice(1).map((journalLineId) => ({ organizationId: org, bankLineId: line.id, journalLineId })) });
    });
    await this.log(u, 'bank.split_matched', bankLineId, { lines: ids.length });
    return { matched: true };
  }
  /** Ledger lines on the account that nothing on a statement has claimed. */
  async unclaimed(u: AuthUser, accountId: string) {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT jl.id, e.number, e.date, e.memo, jl."debitPaise" - jl."creditPaise" AS net FROM books_journal_lines jl JOIN books_journal_entries e ON e.id = jl."entryId"
      WHERE e."organizationId" = ${u.organizationId}::uuid AND jl."accountId" = ${accountId}::uuid
        AND NOT EXISTS (SELECT 1 FROM books_bank_lines b WHERE b."matchedLineId" = jl.id) AND NOT EXISTS (SELECT 1 FROM books_bank_splits s WHERE s."journalLineId" = jl.id)
      ORDER BY e.date DESC LIMIT 300`;
    return { items: rows.map((r) => ({ id: r.id, entryNumber: r.number, date: iso(r.date), memo: r.memo, amountPaise: Number(r.net) })) };
  }

  // ───────── signed-off reconciliation ─────────
  private async position(org: string, accountId: string, to: Date) {
    const [book] = await this.prisma.$queryRaw<{ bal: bigint }[]>`SELECT COALESCE(SUM(jl."debitPaise" - jl."creditPaise"), 0)::bigint AS bal FROM books_journal_lines jl JOIN books_journal_entries e ON e.id = jl."entryId"
      WHERE e."organizationId" = ${org}::uuid AND jl."accountId" = ${accountId}::uuid AND e.date <= ${to}::date`;
    // Entered in the books but not on any statement line dated up to the statement date (cheques in transit and the like).
    const [open] = await this.prisma.$queryRaw<{ net: bigint }[]>`SELECT COALESCE(SUM(jl."debitPaise" - jl."creditPaise"), 0)::bigint AS net FROM books_journal_lines jl JOIN books_journal_entries e ON e.id = jl."entryId"
      WHERE e."organizationId" = ${org}::uuid AND jl."accountId" = ${accountId}::uuid AND e.date <= ${to}::date
        AND NOT EXISTS (SELECT 1 FROM books_bank_lines b WHERE b."matchedLineId" = jl.id AND b.date <= ${to}::date)
        AND NOT EXISTS (SELECT 1 FROM books_bank_splits s JOIN books_bank_lines b ON b.id = s."bankLineId" WHERE s."journalLineId" = jl.id AND b.date <= ${to}::date)`;
    const unmatched = await this.prisma.booksBankLine.count({ where: { organizationId: org, accountId, matchedLineId: null, date: { lte: to } } });
    return { book: book.bal, uncleared: open.net, unmatched };
  }
  async reconciliations(u: AuthUser, accountId?: string) {
    return { items: await this.prisma.booksReconciliation.findMany({ where: { organizationId: u.organizationId, ...(accountId ? { accountId } : {}) }, orderBy: { statementDate: 'desc' }, take: 100 }) };
  }
  async signOff(u: AuthUser, b: SignOffDto) {
    const org = u.organizationId, date = day(b.statementDate);
    await this.moneyAccount(org, b.accountId);
    if (b.statementDate > await orgDay(this.prisma, org)) throw new BadRequestException('The statement date is in the future');
    const last = await this.prisma.booksReconciliation.findFirst({ where: { organizationId: org, accountId: b.accountId }, orderBy: { statementDate: 'desc' } });
    if (last && date <= last.statementDate) throw new ConflictException(`Already signed off through ${iso(last.statementDate)}`);
    const p = await this.position(org, b.accountId, date);
    if (p.unmatched) throw new ConflictException(`${p.unmatched} statement line(s) up to this date are still unmatched`);
    const difference = BigInt(b.statementBalancePaise) - (p.book - p.uncleared);
    if (difference !== 0n) throw new ConflictException(`Does not agree: books ${p.book} less uncleared ${p.uncleared} differs from the statement by ${difference} paise`);
    const made = await this.prisma.booksReconciliation.create({ data: { organizationId: org, accountId: b.accountId, statementDate: date, statementBalancePaise: BigInt(b.statementBalancePaise), bookBalancePaise: p.book, unclearedPaise: p.uncleared, note: b.note, signedOffById: u.id } });
    await this.log(u, 'reconciliation.signed_off', made.id, { statementDate: b.statementDate });
    return made;
  }
  /** Only the latest sign-off can be undone, so the earlier ones stay a continuous record. */
  async reopen(u: AuthUser, id: string) {
    const r = await this.prisma.booksReconciliation.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!r) throw new NotFoundException('Reconciliation not found');
    const later = await this.prisma.booksReconciliation.count({ where: { organizationId: u.organizationId, accountId: r.accountId, statementDate: { gt: r.statementDate } } });
    if (later) throw new ConflictException('Undo the later sign-off first');
    await this.prisma.booksReconciliation.delete({ where: { id } });
    await this.log(u, 'reconciliation.reopened', id, { statementDate: iso(r.statementDate) });
    return { reopened: true };
  }

  // ───────── GSTR-3B working ─────────
  async gstr3b(u: AuthUser, from?: string, to?: string) {
    const org = u.organizationId;
    const now = await orgDate(this.prisma, org);
    const start = from ? day(from) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const end = to ? day(to) : new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    await requireGst(this.prisma, org, 'GSTR-3B');
    const range = { gte: start, lte: end };
    const [invoices, bills, notes] = await Promise.all([
      this.prisma.booksInvoice.findMany({ where: { organizationId: org, status: { notIn: ['DRAFT', 'VOID'] }, issueDate: range }, include: { lines: true } }),
      this.prisma.booksBill.findMany({ where: { organizationId: org, status: { notIn: ['DRAFT', 'VOID'] }, issueDate: range } }),
      this.prisma.booksNote.findMany({ where: { organizationId: org, status: 'ISSUED', date: range }, include: { lines: true } }),
    ]);
    const zero = () => ({ taxablePaise: 0, igstPaise: 0, cgstPaise: 0, sgstPaise: 0, cessPaise: 0 });
    type Box = ReturnType<typeof zero>;
    const add = (box: Box, d: any, sign = 1) => {
      box.taxablePaise += sign * Number(d.subtotalPaise); box.igstPaise += sign * Number(d.igstPaise); box.cgstPaise += sign * Number(d.cgstPaise); box.sgstPaise += sign * Number(d.sgstPaise); box.cessPaise += sign * Number(d.cessPaise ?? 0);
    };
    const outward = zero(), reverse = zero(), itcReverse = zero(), itcOther = zero(); let nilRated = 0;
    const nil = (lines: { gstRate: number; taxablePaise: bigint }[]) => lines.filter((l) => l.gstRate === 0).reduce((s, l) => s + Number(l.taxablePaise), 0);
    for (const i of invoices) { add(outward, i); const z = nil(i.lines); outward.taxablePaise -= z; nilRated += z; }
    for (const b of bills) if (b.reverseCharge) { add(reverse, b); add(itcReverse, b); } else add(itcOther, b);
    for (const n of notes) {
      if (n.kind === 'CREDIT') { add(outward, n, -1); const z = nil(n.lines); outward.taxablePaise += z; nilRated -= z; } else add(itcOther, n, -1);
    }
    itcReverse.taxablePaise = 0; itcOther.taxablePaise = 0;
    const tax = (b: Box) => b.igstPaise + b.cgstPaise + b.sgstPaise + b.cessPaise;
    return {
      from: iso(start), to: iso(end),
      outwardTaxable: outward, outwardNilRatedPaise: nilRated, inwardReverseCharge: reverse, itcReverseCharge: itcReverse, itcAllOther: itcOther,
      // Reverse-charge tax is paid in cash; credit is set only against tax on outward supplies.
      estimatedCashPayablePaise: Math.max(0, tax(outward) - tax(itcReverse) - tax(itcOther)) + tax(reverse),
      note: 'A working summary for your accountant, not a filing. Head-wise set-off rules, blocked credits and exempt or zero-rated supplies are not applied.',
    };
  }

  // ───────── consolidation ─────────
  /** Adds up the books of several organizations the person can already read. Inter-company balances are not eliminated. */
  async consolidated(u: AuthUser, orgs: string | undefined, from?: string, to?: string) {
    const mine = await this.prisma.organizationUser.findMany({ where: { userId: u.id, status: 'ACTIVE' }, include: { organization: { select: { id: true, name: true } } } });
    const readable: { id: string; name: string }[] = [];
    for (const m of mine) {
      const [perms, products] = await Promise.all([this.access.permissionsFor(u.id, m.organizationId), this.access.productsFor(u.id, m.organizationId)]);
      if (perms.has('books.read') && products.some((p) => p.key === 'books')) readable.push(m.organization);
    }
    const wanted = orgs ? [...new Set(orgs.split(','))] : readable.map((o) => o.id);
    if (wanted.some((id) => !readable.some((o) => o.id === id))) throw new BadRequestException('You cannot read the books of one of those organizations');
    const lines = new Map<string, { code: string; name: string; type: string; amountPaise: number; byOrg: Record<string, number> }>();
    const companies: { id: string; name: string; currency: string; incomePaise: number; expensesPaise: number; netProfitPaise: number }[] = [];
    const chosen = readable.filter((x) => wanted.includes(x.id));
    const currency = new Map<string, string>();
    for (const o of chosen) currency.set(o.id, (await primaryEntity(this.prisma, o.id)).baseCurrency);
    // Adding different currencies would give a meaningless figure; translation rules are an accountant's decision.
    if (new Set(currency.values()).size > 1) throw new BadRequestException(`These companies keep their books in different currencies (${chosen.map((o) => `${o.name}: ${currency.get(o.id)}`).join(', ')}). Choose companies with one currency.`);
    for (const o of chosen) {
      const pl = await this.reports.profitAndLoss({ ...u, organizationId: o.id }, from, to);
      companies.push({ id: o.id, name: o.name, currency: currency.get(o.id)!, incomePaise: pl.totalIncomePaise, expensesPaise: pl.totalExpensesPaise, netProfitPaise: pl.netProfitPaise });
      for (const [type, rows] of [['INCOME', pl.income], ['EXPENSE', pl.expenses]] as const) for (const r of rows) {
        const key = `${type}|${r.code}|${r.name}`;
        const row = lines.get(key) ?? { code: r.code, name: r.name, type, amountPaise: 0, byOrg: {} };
        row.amountPaise += r.amountPaise; row.byOrg[o.id] = (row.byOrg[o.id] ?? 0) + r.amountPaise; lines.set(key, row);
      }
    }
    const total = (k: 'incomePaise' | 'expensesPaise' | 'netProfitPaise') => companies.reduce((s, c) => s + c[k], 0);
    return { companies, available: readable, lines: [...lines.values()].sort((a, b) => a.code.localeCompare(b.code)), totalIncomePaise: total('incomePaise'), totalExpensesPaise: total('expensesPaise'), netProfitPaise: total('netProfitPaise'), eliminationsApplied: false };
  }
}

const R = RequirePermissions('books.read'), W = RequirePermissions('books.write'), A = RequirePermissions('books.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('books') @ApiBearerAuth() @RequireProduct('books')
@Controller('books')
export class BooksMoreController {
  constructor(private s: BooksMoreService) {}
  @Get('credits') @R credits(@CurrentUser() u: AuthUser) { return this.s.credits(u); }
  @Post('credits') @W advance(@CurrentUser() u: AuthUser, @Body() b: AdvanceDto) { return this.s.advance(u, b); }
  @Post('credits/:id/apply') @HttpCode(200) @W apply(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: ApplyCreditDto) { return this.s.apply(u, id, b); }
  @Post('credits/:id/refund') @HttpCode(200) @A refund(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: RefundDto) { return this.s.refund(u, id, b); }
  @Post('bank/lines/:id/split-match') @HttpCode(200) @W split(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: SplitMatchDto) { return this.s.splitMatch(u, id, b); }
  @Get('bank/unclaimed/:id') @R unclaimed(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.unclaimed(u, id); }
  @Get('bank/reconciliations') @R list(@CurrentUser() u: AuthUser, @Query() q: PeriodQ) { return this.s.reconciliations(u, q.accountId); }
  @Post('bank/reconciliations') @A sign(@CurrentUser() u: AuthUser, @Body() b: SignOffDto) { return this.s.signOff(u, b); }
  @Post('bank/reconciliations/:id/reopen') @HttpCode(200) @A reopen(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.reopen(u, id); }
  @Get('reports/gstr3b') @R gstr3b(@CurrentUser() u: AuthUser, @Query() q: PeriodQ) { return this.s.gstr3b(u, q.from, q.to); }
  @Get('reports/consolidated') @R consolidated(@CurrentUser() u: AuthUser, @Query() q: PeriodQ) { return this.s.consolidated(u, q.orgs, q.from, q.to); }
}
