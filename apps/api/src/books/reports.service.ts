import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/auth.types';
import { LedgerService } from './ledger.service';

const day = (s?: string) => (s ? new Date(`${s.slice(0, 10)}T00:00:00.000Z`) : undefined);
const n = (v: bigint | null | undefined) => Number(v ?? 0n);

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService, private ledger: LedgerService) {}

  private async totals(orgId: string, from?: string, to?: string) {
    await this.ledger.ensureChart(orgId);
    const date: any = {}; if (from) date.gte = day(from); if (to) date.lte = day(to);
    const g = await this.prisma.booksJournalLine.groupBy({ by: ['accountId'], where: { entry: { organizationId: orgId, ...(from || to ? { date } : {}) } }, _sum: { debitPaise: true, creditPaise: true } });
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
    const rows = await this.totals(u.organizationId, from, to);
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
    const open = await this.prisma.booksInvoice.findMany({ where: { organizationId: u.organizationId, status: { in: ['SENT', 'PARTIAL'] } }, include: { customer: { select: { id: true, name: true } } } });
    const today = Date.now(); const buckets = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90plus'] as const;
    const by = new Map<string, any>();
    for (const i of open) {
      const out = i.totalPaise - i.paidPaise - i.creditedPaise; const late = Math.floor((today - i.dueDate.getTime()) / 86400000);
      const b = late <= 0 ? 'current' : late <= 30 ? 'd1_30' : late <= 60 ? 'd31_60' : late <= 90 ? 'd61_90' : 'd90plus';
      const row = by.get(i.customerId) ?? { customerId: i.customerId, customer: i.customer.name, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90plus: 0, totalPaise: 0 };
      row[b] += n(out); row.totalPaise += n(out); by.set(i.customerId, row);
    }
    const rows = [...by.values()].sort((a, b) => b.totalPaise - a.totalPaise);
    const totals: any = { totalPaise: rows.reduce((s, r) => s + r.totalPaise, 0) }; for (const b of buckets) totals[b] = rows.reduce((s, r) => s + r[b], 0);
    return { rows, totals };
  }

  async gstSummary(u: AuthUser, from?: string, to?: string) {
    const rows = await this.totals(u.organizationId, from, to);
    const get = (k: string, side: 'out' | 'in') => n(rows.find((r) => r.systemKey === k)?.balance);
    const out = { cgst: get('GST_OUT_CGST', 'out'), sgst: get('GST_OUT_SGST', 'out'), igst: get('GST_OUT_IGST', 'out') };
    const inp = { cgst: get('GST_IN_CGST', 'in'), sgst: get('GST_IN_SGST', 'in'), igst: get('GST_IN_IGST', 'in') };
    const so = out.cgst + out.sgst + out.igst, si = inp.cgst + inp.sgst + inp.igst;
    return { from: from ?? null, to: to ?? null, outputPaise: out, inputPaise: inp, totalOutputPaise: so, totalInputPaise: si, netPayablePaise: so - si };
  }

  async dashboard(u: AuthUser) {
    const rows = await this.totals(u.organizationId);
    const bal = (k: string) => n(rows.find((r) => r.systemKey === k)?.balance);
    const m = new Date(); const from = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), 1)).toISOString();
    const pl = await this.profitAndLoss(u, from);
    const overdue = await this.prisma.booksInvoice.aggregate({ where: { organizationId: u.organizationId, status: { in: ['SENT', 'PARTIAL'] }, dueDate: { lt: new Date() } }, _count: true, _sum: { totalPaise: true, paidPaise: true, creditedPaise: true } });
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
