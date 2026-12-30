import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { orgDay } from '../common/time';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { LedgerService } from './ledger.service';
import * as d from './recon.dto';
import { parseStatement } from './statement-parsers';

const day = (s: string) => new Date(`${s}T00:00:00.000Z`);
const iso = (t: Date) => t.toISOString().slice(0, 10);

/** Bank statement import, matching against the ledger, and the period lock. */
@Injectable()
export class BooksReconService {
  constructor(private prisma: PrismaService, private ledger: LedgerService, private audit: AuditService) {}
  private log(u: AuthUser, action: string, entityId?: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `books.${action}`, entity: 'books', entityId, metadata }); }

  private async bankAccount(org: string, id: string) {
    const a = await this.prisma.booksAccount.findFirst({ where: { id, organizationId: org } });
    if (!a) throw new NotFoundException('Account not found');
    if (a.type !== 'ASSET') throw new BadRequestException('Only asset accounts (bank or cash) can be reconciled');
    return a;
  }
  private ser(l: any) { return { ...l, date: iso(l.date), matched: !!l.matchedLineId }; }

  async accounts(u: AuthUser) {
    return this.prisma.booksAccount.findMany({ where: { organizationId: u.organizationId, type: 'ASSET', isActive: true, systemKey: { in: ['BANK', 'CASH'] } }, select: { id: true, code: true, name: true, systemKey: true }, orderBy: { code: 'desc' } });
  }

  async import(u: AuthUser, b: d.ImportDto) {
    await this.bankAccount(u.organizationId, b.accountId);
    const today = await orgDay(this.prisma, u.organizationId);
    const seen = new Map<string, number>(); const rows = [];
    for (const l of b.lines) {
      if (l.amountPaise === 0) throw new BadRequestException('A statement line cannot have a zero amount');
      if (Number.isNaN(day(l.date).getTime()) || iso(day(l.date)) !== l.date) throw new BadRequestException(`Invalid date ${l.date}`);
      if (l.date > today) throw new BadRequestException(`Statement line dated in the future (${l.date})`);
      const base = [l.date, l.amountPaise, l.reference ?? '', l.description.trim()].join('|'); const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
      rows.push({ l, key: `${base}|${n}` });
    }
    const batchId = crypto.randomUUID();
    const r = await this.prisma.booksBankLine.createMany({
      data: rows.map(({ l, key }) => ({ organizationId: u.organizationId, accountId: b.accountId, date: day(l.date), description: l.description.trim(), reference: l.reference, amountPaise: BigInt(l.amountPaise), dedupKey: key, batchId, createdById: u.id })),
      skipDuplicates: true,
    });
    await this.log(u, 'bank.imported', batchId, { added: r.count, skipped: rows.length - r.count });
    return { batchId, added: r.count, skippedDuplicates: rows.length - r.count };
  }

  async importFile(u: AuthUser, b: d.StatementFileDto) {
    const lines = parseStatement(b.format, b.content);
    if (!lines.length) throw new BadRequestException(`No transactions found in this ${b.format.toUpperCase()} file`);
    if (lines.length > 500) throw new BadRequestException('A file may hold at most 500 transactions; export a shorter period');
    return this.import(u, { accountId: b.accountId, lines });
  }

  async list(u: AuthUser, q: d.BankListQ) {
    await this.bankAccount(u.organizationId, q.accountId); const page = q.page ?? 1, pageSize = q.pageSize ?? 25;
    const where: any = { organizationId: u.organizationId, accountId: q.accountId };
    if (q.status === 'matched') where.matchedLineId = { not: null }; if (q.status === 'unmatched') where.matchedLineId = null;
    const [items, total] = await Promise.all([this.prisma.booksBankLine.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }), this.prisma.booksBankLine.count({ where })]);
    return { items: items.map((l) => this.ser(l)), total, page, pageSize };
  }

  private async line(org: string, id: string) {
    const l = await this.prisma.booksBankLine.findFirst({ where: { id, organizationId: org } }); if (!l) throw new NotFoundException('Statement line not found'); return l;
  }

  /** Ledger lines on the account with exactly this net amount that no statement line has claimed yet, closest date first. */
  private async candidatesFor(org: string, l: { accountId: string; amountPaise: bigint; date: Date }, limit = 10) {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT jl.id, e.number, e.date, e.memo, e.source, jl."debitPaise" - jl."creditPaise" AS net, ABS(e.date - ${l.date}::date) AS gap
      FROM books_journal_lines jl JOIN books_journal_entries e ON e.id = jl."entryId"
      WHERE e."organizationId" = ${org}::uuid AND jl."accountId" = ${l.accountId}::uuid
        AND jl."debitPaise" - jl."creditPaise" = ${l.amountPaise}
        AND NOT EXISTS (SELECT 1 FROM books_bank_lines b WHERE b."matchedLineId" = jl.id)
        AND NOT EXISTS (SELECT 1 FROM books_bank_splits s WHERE s."journalLineId" = jl.id)
      ORDER BY gap ASC, e.date ASC LIMIT ${limit}`;
    return rows.map((r) => ({ journalLineId: r.id, entryNumber: r.number, date: iso(r.date), memo: r.memo, source: r.source, amountPaise: Number(r.net), daysApart: Number(r.gap) }));
  }
  async candidates(u: AuthUser, id: string) {
    const l = await this.line(u.organizationId, id); if (l.matchedLineId) throw new BadRequestException('Statement line is already matched');
    return this.candidatesFor(u.organizationId, l);
  }

  private async doMatch(org: string, userId: string, bankLineId: string, journalLineId: string) {
    const bl = await this.line(org, bankLineId);
    const jl = await this.prisma.booksJournalLine.findFirst({ where: { id: journalLineId, accountId: bl.accountId, entry: { organizationId: org } } });
    if (!jl) throw new BadRequestException('That ledger line is not on this account');
    if (jl.debitPaise - jl.creditPaise !== bl.amountPaise) throw new BadRequestException('Amounts differ — a statement line must match one ledger line of exactly the same amount');
    if (await this.prisma.booksBankSplit.count({ where: { journalLineId } })) throw new ConflictException('That ledger line is already matched to another statement line');
    try {
      const r = await this.prisma.booksBankLine.updateMany({ where: { id: bankLineId, organizationId: org, matchedLineId: null }, data: { matchedLineId: journalLineId, matchedAt: new Date(), matchedById: userId } });
      if (r.count !== 1) throw new ConflictException('Statement line is already matched');
    } catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('That ledger line is already matched to another statement line'); throw e; }
  }
  async match(u: AuthUser, id: string, b: d.MatchDto) { await this.doMatch(u.organizationId, u.id, id, b.journalLineId); await this.log(u, 'bank.matched', id, { journalLineId: b.journalLineId }); return this.ser(await this.line(u.organizationId, id)); }
  async unmatch(u: AuthUser, id: string) {
    const line = await this.line(u.organizationId, id);
    const signed = await this.prisma.booksReconciliation.findFirst({ where: { organizationId: u.organizationId, accountId: line.accountId, statementDate: { gte: line.date } } });
    if (signed) throw new ConflictException('This line is part of a signed-off reconciliation; reopen it first');
    const r = await this.prisma.booksBankLine.updateMany({ where: { id, organizationId: u.organizationId, matchedLineId: { not: null } }, data: { matchedLineId: null, matchedAt: null, matchedById: null } });
    if (r.count !== 1) { await this.line(u.organizationId, id); throw new BadRequestException('Statement line is not matched'); }
    await this.prisma.booksBankSplit.deleteMany({ where: { bankLineId: id } });
    await this.log(u, 'bank.unmatched', id); return this.ser(await this.line(u.organizationId, id));
  }

  /** For lines with no ledger entry yet (bank charges, interest): post the entry and match it in one transaction. */
  async createEntry(u: AuthUser, id: string, b: d.EntryFromLineDto) {
    const l = await this.line(u.organizationId, id); if (l.matchedLineId) throw new BadRequestException('Statement line is already matched');
    if (b.counterAccountId === l.accountId) throw new BadRequestException('Choose a different account for the other side of the entry');
    const amt = l.amountPaise < 0n ? -l.amountPaise : l.amountPaise;
    const entry = await this.prisma.$transaction(async (tx) => {
      const e = await this.ledger.post(tx, u.organizationId, { date: l.date, memo: b.memo ?? `Bank: ${l.description}`, source: 'BANK', sourceId: l.id, userId: u.id,
        lines: l.amountPaise > 0n ? [{ accountId: l.accountId, debit: amt }, { accountId: b.counterAccountId, credit: amt }] : [{ accountId: b.counterAccountId, debit: amt }, { accountId: l.accountId, credit: amt }] });
      const jl = await tx.booksJournalLine.findFirstOrThrow({ where: { entryId: e.id, accountId: l.accountId } });
      const r = await tx.booksBankLine.updateMany({ where: { id, organizationId: u.organizationId, matchedLineId: null }, data: { matchedLineId: jl.id, matchedAt: new Date(), matchedById: u.id } });
      if (r.count !== 1) throw new ConflictException('Statement line is already matched');
      return e;
    });
    await this.log(u, 'bank.entry_created', id, { entry: entry.number });
    return { entryNumber: entry.number, line: this.ser(await this.line(u.organizationId, id)) };
  }

  /** Matches only when the answer is unambiguous: exactly one unclaimed ledger line with the same amount within 5 days. */
  async autoMatch(u: AuthUser, b: d.AccountQ) {
    await this.bankAccount(u.organizationId, b.accountId);
    const lines = await this.prisma.booksBankLine.findMany({ where: { organizationId: u.organizationId, accountId: b.accountId, matchedLineId: null }, orderBy: { date: 'asc' } });
    let matched = 0; const claimed = new Set<string>();
    for (const l of lines) {
      const c = (await this.candidatesFor(u.organizationId, l, 5)).filter((x) => x.daysApart <= 5 && !claimed.has(x.journalLineId));
      if (c.length !== 1) continue;
      try { await this.doMatch(u.organizationId, u.id, l.id, c[0].journalLineId); claimed.add(c[0].journalLineId); matched++; } catch { /* lost a race: leave for manual review */ }
    }
    await this.log(u, 'bank.auto_matched', undefined, { matched, considered: lines.length });
    return { matched, remaining: lines.length - matched };
  }

  async summary(u: AuthUser, q: d.AccountQ) {
    const acc = await this.bankAccount(u.organizationId, q.accountId); const org = u.organizationId;
    const [book] = await this.prisma.$queryRaw<{ bal: bigint; n: bigint }[]>`SELECT COALESCE(SUM(jl."debitPaise" - jl."creditPaise"), 0) AS bal, COUNT(*) AS n FROM books_journal_lines jl JOIN books_journal_entries e ON e.id = jl."entryId" WHERE e."organizationId" = ${org}::uuid AND jl."accountId" = ${q.accountId}::uuid`;
    const [unclr] = await this.prisma.$queryRaw<{ net: bigint; n: bigint }[]>`SELECT COALESCE(SUM(jl."debitPaise" - jl."creditPaise"), 0) AS net, COUNT(*) AS n FROM books_journal_lines jl JOIN books_journal_entries e ON e.id = jl."entryId" WHERE e."organizationId" = ${org}::uuid AND jl."accountId" = ${q.accountId}::uuid AND NOT EXISTS (SELECT 1 FROM books_bank_lines b WHERE b."matchedLineId" = jl.id) AND NOT EXISTS (SELECT 1 FROM books_bank_splits s WHERE s."journalLineId" = jl.id)`;
    const [st] = await this.prisma.$queryRaw<{ total: bigint; matched: bigint; unmatched: bigint; un_n: bigint; m_n: bigint }[]>`SELECT COALESCE(SUM("amountPaise"), 0) AS total, COALESCE(SUM("amountPaise") FILTER (WHERE "matchedLineId" IS NOT NULL), 0) AS matched, COALESCE(SUM("amountPaise") FILTER (WHERE "matchedLineId" IS NULL), 0) AS unmatched, COUNT(*) FILTER (WHERE "matchedLineId" IS NULL) AS un_n, COUNT(*) FILTER (WHERE "matchedLineId" IS NOT NULL) AS m_n FROM books_bank_lines WHERE "organizationId" = ${org}::uuid AND "accountId" = ${q.accountId}::uuid`;
    const n = (v: bigint) => Number(v);
    return {
      account: { id: acc.id, code: acc.code, name: acc.name },
      bookBalancePaise: n(book.bal), // everything in the ledger
      clearedBalancePaise: n(book.bal) - n(unclr.net), // ledger lines the bank has confirmed
      unclearedLedger: { count: n(unclr.n), netPaise: n(unclr.net) }, // in books, not yet seen on a statement
      statement: { totalPaise: n(st.total), matchedCount: n(st.m_n), unmatchedCount: n(st.un_n), unmatchedNetPaise: n(st.unmatched) }, // on the statement, not yet in books
      // Books + (statement items not yet booked) − (books items not yet on the statement) should equal the statement total once opening balances are aligned.
      reconciled: n(st.un_n) === 0,
    };
  }

  // ───────── period lock ─────────
  async getLock(u: AuthUser) {
    const l = await this.prisma.booksPeriodLock.findUnique({ where: { organizationId: u.organizationId } });
    return { lockedThrough: l ? iso(l.lockedThrough) : null, lockedAt: l?.lockedAt ?? null, lockedById: l?.lockedById ?? null };
  }
  async setLock(u: AuthUser, b: d.LockDto) {
    const to = day(b.lockedThrough); if (Number.isNaN(to.getTime()) || iso(to) !== b.lockedThrough) throw new BadRequestException('Invalid date');
    if (b.lockedThrough > await orgDay(this.prisma, u.organizationId)) throw new BadRequestException('Cannot lock a period that has not ended yet');
    const cur = await this.prisma.booksPeriodLock.findUnique({ where: { organizationId: u.organizationId } });
    const reopening = !!cur && to < cur.lockedThrough;
    if (reopening && !b.reason) throw new BadRequestException('Give a reason when reopening a closed period');
    const unmatched = await this.prisma.booksBankLine.count({ where: { organizationId: u.organizationId, matchedLineId: null, date: { lte: to } } });
    await this.prisma.booksPeriodLock.upsert({ where: { organizationId: u.organizationId }, create: { organizationId: u.organizationId, lockedThrough: to, lockedById: u.id }, update: { lockedThrough: to, lockedById: u.id, lockedAt: new Date() } });
    await this.log(u, reopening ? 'period.reopened' : 'period.locked', undefined, { from: cur ? iso(cur.lockedThrough) : null, to: b.lockedThrough, reason: b.reason, unmatchedStatementLines: unmatched });
    return { ...(await this.getLock(u)), reopened: reopening, warnings: unmatched ? [`${unmatched} bank statement line(s) in this period are still unmatched`] : [] };
  }
  /**
   * Moves income and expense balances up to `yearEnd` into retained earnings. Only what is not already
   * closed moves, so a second run after a late entry closes just the difference.
   */
  async closeYear(u: AuthUser, yearEnd: string) {
    const org = u.organizationId, date = day(yearEnd);
    if (Number.isNaN(date.getTime()) || iso(date) !== yearEnd) throw new BadRequestException('Invalid date');
    if (yearEnd >= await orgDay(this.prisma, org)) throw new BadRequestException('The year has not ended yet');
    await this.ledger.ensureChart(org);
    const retained = await this.retainedEarnings(org);
    const result = await this.prisma.$transaction(async (tx) => {
      // One close at a time per organization.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'year-close:' + org}))`;
      const sums = await tx.booksJournalLine.groupBy({ by: ['accountId'], where: { account: { organizationId: org, type: { in: ['INCOME', 'EXPENSE'] } }, entry: { organizationId: org, date: { lte: date } } }, _sum: { debitPaise: true, creditPaise: true } });
      let profit = 0n; const lines: { accountId: string; debit?: bigint; credit?: bigint }[] = [];
      for (const s of sums) {
        const net = (s._sum.creditPaise ?? 0n) - (s._sum.debitPaise ?? 0n);
        if (!net) continue;
        profit += net;
        lines.push(net > 0n ? { accountId: s.accountId, debit: net } : { accountId: s.accountId, credit: -net });
      }
      if (!lines.length) throw new ConflictException(`There is nothing to close up to ${yearEnd}`);
      if (profit) lines.push(profit > 0n ? { accountId: retained, credit: profit } : { accountId: retained, debit: -profit });
      const entry = await this.ledger.post(tx, org, { date, memo: `Year-end close to ${yearEnd}`, source: 'CLOSING', userId: u.id, lines });
      return { entryId: entry.id, number: entry.number, profitPaise: Number(profit) };
    });
    await this.log(u, 'year.closed', result.entryId, { yearEnd, profitPaise: result.profitPaise });
    return result;
  }
  private async retainedEarnings(org: string) {
    const found = await this.prisma.booksAccount.findFirst({ where: { organizationId: org, systemKey: 'RETAINED' } });
    if (found) return found.id;
    const codes = new Set((await this.prisma.booksAccount.findMany({ where: { organizationId: org }, select: { code: true } })).map((a) => a.code));
    let code = 3900; while (codes.has(String(code))) code++;
    const made = await this.prisma.booksAccount.create({ data: { organizationId: org, code: String(code), name: 'Retained earnings', type: 'EQUITY', systemKey: 'RETAINED' } });
    return made.id;
  }

  /** Friendly pre-check used by the ledger (the database trigger is the backstop). */
  async assertOpen(tx: any, org: string, date: Date) {
    const l = await tx.booksPeriodLock.findUnique({ where: { organizationId: org } });
    if (l && date <= l.lockedThrough) throw new BadRequestException(`Books are locked through ${iso(l.lockedThrough)} — cannot post an entry dated ${iso(date)}`);
  }
}
