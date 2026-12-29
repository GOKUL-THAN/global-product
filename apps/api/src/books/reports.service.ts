import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { orgDate, orgDay } from '../common/time';
import type { AuthUser } from '../common/auth.types';
import { LedgerService } from './ledger.service';
import { requireGst } from './tax/entity';

const day = (s?: string) => (s ? new Date(`${s.slice(0, 10)}T00:00:00.000Z`) : undefined);
const n = (v: bigint | null | undefined) => Number(v ?? 0n);

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService, private ledger: LedgerService) {}

  /** `closing: false` leaves out year-end closing entries, so profit and loss keeps showing what was earned. */
  private async totals(orgId: string, from?: string, to?: string, closing = true) {
    await this.ledger.ensureChart(orgId);
    const date: any = {}; if (from) date.gte = day(from); if (to) date.lte = day(to);
    const g = await this.prisma.booksJournalLine.groupBy({ by: ['accountId'], where: { entry: { organizationId: orgId, ...(from || to ? { date } : {}), ...(closing ? {} : { source: { not: 'CLOSING' } }) } }, _sum: { debitPaise: true, creditPaise: true } });
    const accounts = await this.prisma.booksAccount.findMany({ where: { organizationId: orgId }, orderBy: { code: 'asc' } });
    return accounts.map((a) => {
      const x = g.find((r) => r.accountId === a.id);
      const debit = x?._sum.debitPaise ?? 0n, credit = x?._sum.creditPaise ?? 0n;
      const natural = a.type === 'ASSET' || a.type === 'EXPENSE' ? debit - credit : credit - debit;
      return { id: a.id, code: a.code, name: a.name, type: a.type, systemKey: a.systemKey, debit, credit, balance: natural };
    });
  }

  async trialBalance(u: AuthUser, to?: string) {
    const rows = (await this.totals(u.organizationId, undefined, to)).filter((r) => r.debit || r.credit);
    const out = rows.map((r) => { const net = r.debit - r.credit; return { code: r.code, name: r.name, type: r.type, debitPaise: n(net > 0n ? net : 0n), creditPaise: n(net < 0n ? -net : 0n) }; });
    const debit = out.reduce((s, r) => s + r.debitPaise, 0), credit = out.reduce((s, r) => s + r.creditPaise, 0);
    return { rows: out, totalDebitPaise: debit, totalCreditPaise: credit, balanced: debit === credit };
  }

  async profitAndLoss(u: AuthUser, from?: string, to?: string) {
    const rows = await this.totals(u.organizationId, from, to, false);
    const income = rows.filter((r) => r.type === 'INCOME' && r.balance !== 0n).map((r) => ({ code: r.code, name: r.name, amountPaise: n(r.balance) }));
    const expenses = rows.filter((r) => r.type === 'EXPENSE' && r.balance !== 0n).map((r) => ({ code: r.code, name: r.name, amountPaise: n(r.balance) }));
    const totalIncome = income.reduce((s, r) => s + r.amountPaise, 0), totalExpenses = expenses.reduce((s, r) => s + r.amountPaise, 0);
    return { from: from ?? null, to: to ?? null, income, expenses, totalIncomePaise: totalIncome, totalExpensesPaise: totalExpenses, netProfitPaise: totalIncome - totalExpenses };
  }

  async balanceSheet(u: AuthUser, asOf?: string) {
    const rows = await this.totals(u.organizationId, undefined, asOf);
    const pick = (t: string) => rows.filter((r) => r.type === t && r.balance !== 0n).map((r) => ({ code: r.code, name: r.name, amountPaise: n(r.balance) }));
    const assets = pick('ASSET'), liabilities = pick('LIABILITY'), equity = pick('EQUITY');
    const earnings = rows.filter((r) => r.type === 'INCOME').reduce((s, r) => s + r.balance, 0n) - rows.filter((r) => r.type === 'EXPENSE').reduce((s, r) => s + r.balance, 0n);
    const sum = (a: { amountPaise: number }[]) => a.reduce((s, r) => s + r.amountPaise, 0);
    const totalAssets = sum(assets), totalLiab = sum(liabilities), totalEquity = sum(equity) + n(earnings);
    return { asOf: asOf ?? null, assets, liabilities, equity, currentEarningsPaise: n(earnings), totalAssetsPaise: totalAssets, totalLiabilitiesPaise: totalLiab, totalEquityPaise: totalEquity, balanced: totalAssets === totalLiab + totalEquity };
  }

  async generalLedger(u: AuthUser, accountId: string | undefined, from?: string, to?: string) {
    if (!accountId) throw new BadRequestException('accountId is required');
    const acct = await this.prisma.booksAccount.findFirst({ where: { id: accountId, organizationId: u.organizationId } });
    if (!acct) throw new NotFoundException('Account not found');
    const sign = acct.type === 'ASSET' || acct.type === 'EXPENSE' ? 1n : -1n;
    let opening = 0n;
    if (from) { const o = await this.prisma.booksJournalLine.aggregate({ where: { accountId, entry: { organizationId: u.organizationId, date: { lt: day(from) } } }, _sum: { debitPaise: true, creditPaise: true } }); opening = sign * ((o._sum.debitPaise ?? 0n) - (o._sum.creditPaise ?? 0n)); }
    const date: any = {}; if (from) date.gte = day(from); if (to) date.lte = day(to);
    const lines = await this.prisma.booksJournalLine.findMany({ where: { accountId, entry: { organizationId: u.organizationId, ...(from || to ? { date } : {}) } }, include: { entry: true }, orderBy: [{ entry: { date: 'asc' } }, { entry: { number: 'asc' } }] });
    let run = opening;
    const rows = lines.map((l) => { run += sign * (l.debitPaise - l.creditPaise); return { date: l.entry.date, number: l.entry.number, memo: l.entry.memo, debitPaise: n(l.debitPaise), creditPaise: n(l.creditPaise), balancePaise: n(run) }; });
    return { account: { code: acct.code, name: acct.name, type: acct.type }, openingPaise: n(opening), rows, closingPaise: n(run) };
  }

  async receivablesAging(u: AuthUser) {
    const buckets = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90plus'] as const;
    const today = await orgDay(this.prisma, u.organizationId);
    // Added up in the database: an organization can have far more open invoices than are worth loading.
    const found = await this.prisma.$queryRaw<Record<string, any>[]>`
      SELECT c.id AS "customerId", c.name AS customer,
        COALESCE(SUM(out) FILTER (WHERE late <= 0), 0)::bigint AS current,
        COALESCE(SUM(out) FILTER (WHERE late BETWEEN 1 AND 30), 0)::bigint AS d1_30,
        COALESCE(SUM(out) FILTER (WHERE late BETWEEN 31 AND 60), 0)::bigint AS d31_60,
        COALESCE(SUM(out) FILTER (WHERE late BETWEEN 61 AND 90), 0)::bigint AS d61_90,
        COALESCE(SUM(out) FILTER (WHERE late > 90), 0)::bigint AS d90plus,
        SUM(out)::bigint AS "totalPaise"
      FROM (SELECT "customerId", "totalPaise" - "paidPaise" - "creditedPaise" AS out, ${today}::date - "dueDate" AS late
            FROM books_invoices WHERE "organizationId" = ${u.organizationId}::uuid AND status IN ('SENT', 'PARTIAL')) i
      JOIN books_parties c ON c.id = i."customerId"
      GROUP BY c.id, c.name ORDER BY SUM(out) DESC, c.name`;
    const rows = found.map((r) => ({ customerId: r.customerId as string, customer: r.customer as string, ...(Object.fromEntries([...buckets, 'totalPaise'].map((k) => [k, n(r[k])])) as Record<string, number>) }));
    const totals: Record<string, number> = {};
    for (const k of ['totalPaise', ...buckets]) totals[k] = rows.reduce((s, r) => s + (r as any)[k], 0);
    return { rows, totals };
  }

  async gstSummary(u: AuthUser, from?: string, to?: string) {
    await requireGst(this.prisma, u.organizationId, 'The GST summary');
    const rows = await this.totals(u.organizationId, from, to);
    const get = (k: string, side: 'out' | 'in') => n(rows.find((r) => r.systemKey === k)?.balance);
    const out = { cgst: get('GST_OUT_CGST', 'out'), sgst: get('GST_OUT_SGST', 'out'), igst: get('GST_OUT_IGST', 'out') };
    const inp = { cgst: get('GST_IN_CGST', 'in'), sgst: get('GST_IN_SGST', 'in'), igst: get('GST_IN_IGST', 'in') };
    const so = out.cgst + out.sgst + out.igst, si = inp.cgst + inp.sgst + inp.igst;
    return { from: from ?? null, to: to ?? null, outputPaise: out, inputPaise: inp, totalOutputPaise: so, totalInputPaise: si, netPayablePaise: so - si };
  }

  /** Invoice-wise outward supplies for preparing GSTR-1. It is a working list, not a filing. */
  async outwardSupplies(u: AuthUser, from?: string, to?: string) {
    await requireGst(this.prisma, u.organizationId, 'GSTR-1');
    const rows = await this.prisma.booksInvoice.findMany({
      where: { organizationId: u.organizationId, status: { in: ['SENT', 'PARTIAL', 'PAID'] }, issueDate: { gte: from ? new Date(from) : undefined, lte: to ? new Date(to) : undefined } },
      include: { customer: { select: { name: true, gstin: true } }, lines: true }, orderBy: { issueDate: 'asc' }, take: 10000,
    });
    // A cell starting with = + - @ would run as a formula in a spreadsheet.
    const cell = (v: unknown) => { const t = String(v ?? ''); return `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
    const money = (x: number) => (x / 100).toFixed(2);
    const out = [['Type', 'GSTIN', 'Customer', 'Invoice', 'Date', 'Place of supply', 'HSN/SAC', 'GST rate', 'Taxable value', 'Tax'].map(cell).join(',')];
    for (const i of rows) for (const l of i.lines)
      out.push([i.customer.gstin ? 'B2B' : 'B2C', i.customer.gstin, i.customer.name, i.number, i.issueDate.toISOString().slice(0, 10), i.placeOfSupply, l.hsn, l.gstRate, money(n(l.taxablePaise)), money(n(l.taxPaise))].map(cell).join(','));
    return out.join('\r\n');
  }

  async dashboard(u: AuthUser) {
    const rows = await this.totals(u.organizationId);
    const bal = (k: string) => n(rows.find((r) => r.systemKey === k)?.balance);
    const m = await orgDate(this.prisma, u.organizationId); const from = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), 1)).toISOString();
    const pl = await this.profitAndLoss(u, from);
    const overdue = await this.prisma.booksInvoice.aggregate({ where: { organizationId: u.organizationId, status: { in: ['SENT', 'PARTIAL'] }, dueDate: { lt: m } }, _count: true, _sum: { totalPaise: true, paidPaise: true, creditedPaise: true } });
    return { receivablesPaise: bal('AR'), payablesPaise: bal('AP'), cashPaise: bal('CASH') + bal('BANK'), incomeThisMonthPaise: pl.totalIncomePaise, expensesThisMonthPaise: pl.totalExpensesPaise, netProfitThisMonthPaise: pl.netProfitPaise,
      overdueInvoices: overdue._count, overduePaise: n(overdue._sum.totalPaise) - n(overdue._sum.paidPaise) - n(overdue._sum.creditedPaise) };
  }

  async cashFlow(u: AuthUser, from?: string, to?: string) {
    const cashAccts = await this.prisma.booksAccount.findMany({
      where: { organizationId: u.organizationId, systemKey: { in: ['CASH', 'BANK'] } },
      select: { id: true, code: true, name: true },
    });
    const ids = cashAccts.map((a) => a.id);
    if (!ids.length) return { openingPaise: 0, inflowsPaise: 0, outflowsPaise: 0, netCashFlowPaise: 0, closingPaise: 0, items: [] };

    const fromDate = from ? new Date(from) : undefined;
    const toDate = to ? new Date(to) : undefined;

    const openingAgg = fromDate
      ? await this.prisma.booksJournalLine.aggregate({
          where: { accountId: { in: ids }, entry: { organizationId: u.organizationId, date: { lt: fromDate } } },
          _sum: { debitPaise: true, creditPaise: true },
        })
      : null;
    const openingPaise = openingAgg ? n(openingAgg._sum.debitPaise) - n(openingAgg._sum.creditPaise) : 0;

    const lines = await this.prisma.booksJournalLine.findMany({
      where: {
        accountId: { in: ids },
        entry: {
          organizationId: u.organizationId,
          ...(fromDate || toDate ? { date: { ...(fromDate && { gte: fromDate }), ...(toDate && { lte: toDate }) } } : {}),
        },
      },
      include: { entry: { select: { date: true, number: true, memo: true } } },
      orderBy: [{ entry: { date: 'asc' } }, { id: 'asc' }],
      take: 500,
    });

    let inflowsPaise = 0;
    let outflowsPaise = 0;
    const items = lines.map((l) => {
      const net = n(l.debitPaise) - n(l.creditPaise);
      if (net >= 0) inflowsPaise += net;
      else outflowsPaise += -net;
      return {
        date: l.entry.date,
        number: l.entry.number,
        memo: l.entry.memo ?? 'Cash movement',
        inflowPaise: net >= 0 ? net : 0,
        outflowPaise: net < 0 ? -net : 0,
      };
    });
    const netCashFlowPaise = inflowsPaise - outflowsPaise;
    return { openingPaise, inflowsPaise, outflowsPaise, netCashFlowPaise, closingPaise: openingPaise + netCashFlowPaise, items };
  }
}
