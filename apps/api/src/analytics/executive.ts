import { breachedWhere } from '../desk/sla';
import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { orgDate } from '../common/time';
import { AccessService } from '../common/access.service';
import { CurrentUser } from '../common/guards';
import type { AuthUser } from '../common/auth.types';
import { InventoryService } from '../inventory/inventory.service';

const PERIODS = ['month', 'quarter', 'year'] as const;
type Period = (typeof PERIODS)[number];
export class ExecutiveQuery { @IsOptional() @IsIn(PERIODS) period?: Period }

const utc = (y: number, m: number, d = 1) => new Date(Date.UTC(y, m, d));
const iso = (t: Date) => t.toISOString().slice(0, 10);
const DAY = 86400e3;

/**
 * The period so far, and the same stretch of the period before it. The year is the Indian financial year (from 1 April);
 * its quarters are the calendar quarters. A day that does not exist in the earlier month is moved to that month's end.
 */
export function periodRange(period: Period, today: Date) {
  const y = today.getUTCFullYear(), m = today.getUTCMonth(), d = today.getUTCDate();
  const months = period === 'month' ? 1 : period === 'quarter' ? 3 : 12;
  const from = period === 'month' ? utc(y, m) : period === 'quarter' ? utc(y, m - (m % 3)) : utc(m >= 3 ? y : y - 1, 3);
  const prevFrom = utc(from.getUTCFullYear(), from.getUTCMonth() - months);
  const lastDay = utc(y, m - months + 1, 0).getUTCDate();
  const prevTo = utc(y, m - months, Math.min(d, lastDay));
  return { from, to: utc(y, m, d), prevFrom, prevTo };
}

const change = (current: number, previous: number) => (previous ? Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10 : null);
const pair = (current: number, previous: number) => ({ current, previous, changePct: change(current, previous) });
const rate = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : null);

@Injectable()
export class ExecutiveService {
  constructor(private prisma: PrismaService, private access: AccessService, private inventory: InventoryService) {}

  /** Each section appears only if the viewer holds that product and its read permission, and follows that product's own visibility rules. */
  async summary(u: AuthUser, period: Period = 'month') {
    const products = new Set((await this.access.productsFor(u.id, u.organizationId)).map((p) => p.key));
    const may = (p: string) => products.has(p) && u.permissions.has(`${p}.read`);
    const today = await orgDate(this.prisma, u.organizationId); const r = periodRange(period, today);
    const [money, sales, work, support, people, stock] = await Promise.all([
      may('books') ? this.money(u, r) : null,
      may('crm') ? this.sales(u, r) : null,
      may('projects') ? this.work(u, r.to) : null,
      may('desk') ? this.support(u, r) : null,
      may('people') ? this.people(u, r.to) : null,
      may('inventory') ? this.stock(u) : null,
    ]);
    return {
      period, from: iso(r.from), to: iso(r.to), previousFrom: iso(r.prevFrom), previousTo: iso(r.prevTo), generatedAt: new Date().toISOString(),
      money, sales, work, support, people, stock,
      attention: this.attention({ money, work, support, stock }),
    };
  }

  private async money(u: AuthUser, r: ReturnType<typeof periodRange>) {
    const org = u.organizationId;
    const trendFrom = utc(r.to.getUTCFullYear(), r.to.getUTCMonth() - 11);
    const first = trendFrom < r.prevFrom ? trendFrom : r.prevFrom;
    const [days, balances, overdue, customers] = await Promise.all([
      this.prisma.$queryRaw<{ date: Date; type: string; amount: number }[]>`
        SELECT e.date, a.type, SUM(l."debitPaise" - l."creditPaise")::float8 AS amount
        FROM books_journal_lines l JOIN books_journal_entries e ON e.id = l."entryId" JOIN books_accounts a ON a.id = l."accountId"
        WHERE e."organizationId" = ${org}::uuid AND a.type IN ('INCOME', 'EXPENSE') AND e.source <> 'CLOSING' AND e.date >= ${first}::date AND e.date <= ${r.to}::date
        GROUP BY e.date, a.type`,
      this.prisma.$queryRaw<{ key: string; amount: number }[]>`
        SELECT CASE WHEN a."systemKey" IN ('CASH', 'BANK') THEN 'CASH' ELSE a."systemKey" END AS key, SUM(l."debitPaise" - l."creditPaise")::float8 AS amount
        FROM books_journal_lines l JOIN books_journal_entries e ON e.id = l."entryId" JOIN books_accounts a ON a.id = l."accountId"
        WHERE e."organizationId" = ${org}::uuid AND a."systemKey" IN ('CASH', 'BANK', 'AR', 'AP') AND e.date <= ${r.to}::date
        GROUP BY 1`,
      this.prisma.booksInvoice.aggregate({ where: { organizationId: org, status: { in: ['SENT', 'PARTIAL'] }, dueDate: { lt: r.to } }, _count: true, _sum: { totalPaise: true, paidPaise: true, creditedPaise: true } }),
      this.prisma.booksInvoice.groupBy({ by: ['customerId'], where: { organizationId: org, status: { in: ['SENT', 'PARTIAL', 'PAID'] }, issueDate: { gte: new Date(r.to.getTime() - 365 * DAY) } } }),
    ]);
    // Income is credit-natured, so its debit-minus-credit is negated.
    const total = (type: 'INCOME' | 'EXPENSE', from: Date, to: Date) =>
      days.reduce((s, x) => (x.type === type && x.date >= from && x.date <= to ? s + (type === 'INCOME' ? -x.amount : x.amount) : s), 0);
    const revenue = pair(total('INCOME', r.from, r.to), total('INCOME', r.prevFrom, r.prevTo));
    const expenses = pair(total('EXPENSE', r.from, r.to), total('EXPENSE', r.prevFrom, r.prevTo));
    const trend = Array.from({ length: 12 }, (_, i) => {
      const from = utc(trendFrom.getUTCFullYear(), trendFrom.getUTCMonth() + i); const to = utc(from.getUTCFullYear(), from.getUTCMonth() + 1, 0);
      return { month: iso(from).slice(0, 7), revenuePaise: total('INCOME', from, to), expensesPaise: total('EXPENSE', from, to) };
    });
    const bal = (k: string) => balances.find((b) => b.key === k)?.amount ?? 0;
    return {
      revenuePaise: revenue, expensesPaise: expenses, netProfitPaise: pair(revenue.current - expenses.current, revenue.previous - expenses.previous),
      cashPaise: bal('CASH'), receivablesPaise: bal('AR'), payablesPaise: 0 - bal('AP'),
      overdueInvoices: overdue._count, overduePaise: Number((overdue._sum.totalPaise ?? 0n) - (overdue._sum.paidPaise ?? 0n) - (overdue._sum.creditedPaise ?? 0n)),
      activeCustomers: customers.length, trend,
    };
  }

  private async sales(u: AuthUser, r: ReturnType<typeof periodRange>) {
    // Same rule as CRM's own lists: with private records on, only crm.admin sees other people's.
    const own = !u.permissions.has('crm.admin') && (await this.prisma.crmSettings.findUnique({ where: { organizationId: u.organizationId } }))?.privateRecords ? { ownerId: u.id } : {};
    const base = { organizationId: u.organizationId, deletedAt: null, ...own };
    const within = (from: Date, to: Date) => ({ gte: from, lt: new Date(to.getTime() + DAY) });
    const one = async (from: Date, to: Date) => {
      const createdAt = within(from, to);
      const [leads, converted, won, lost] = await Promise.all([
        this.prisma.crmLead.count({ where: { ...base, createdAt } }),
        this.prisma.crmLead.count({ where: { ...base, createdAt, status: 'CONVERTED' } }),
        this.prisma.crmDeal.aggregate({ where: { ...base, stage: 'WON', closedAt: createdAt }, _count: true, _sum: { amountPaise: true } }),
        this.prisma.crmDeal.count({ where: { ...base, stage: 'LOST', closedAt: createdAt } }),
      ]);
      return { leads, converted, won: won._count, wonPaise: Number(won._sum.amountPaise ?? 0n), lost };
    };
    const [cur, prev, open] = await Promise.all([
      one(r.from, r.to), one(r.prevFrom, r.prevTo),
      this.prisma.crmDeal.aggregate({ where: { ...base, stage: { notIn: ['WON', 'LOST'] } }, _count: true, _sum: { amountPaise: true } }),
    ]);
    return {
      newLeads: pair(cur.leads, prev.leads), wonDeals: pair(cur.won, prev.won), wonPaise: pair(cur.wonPaise, prev.wonPaise),
      leadConversionPct: rate(cur.converted, cur.leads), winRatePct: rate(cur.won, cur.won + cur.lost),
      openDeals: open._count, pipelinePaise: Number(open._sum.amountPaise ?? 0n), ownRecordsOnly: 'ownerId' in own,
    };
  }

  private async work(u: AuthUser, today: Date) {
    const all = u.permissions.has('projects.admin') || u.permissions.has('projects.write');
    const where = { organizationId: u.organizationId, ...(all ? {} : { members: { some: { userId: u.id } } }) };
    const projects = await this.prisma.projProject.groupBy({ by: ['status'], where, _count: true });
    const task = { organizationId: u.organizationId, project: { ...where, status: { not: 'CANCELLED' } } };
    const [tasks, done, overdue] = await Promise.all([
      this.prisma.projTask.count({ where: task }),
      this.prisma.projTask.count({ where: { ...task, status: 'DONE' } }),
      this.prisma.projTask.count({ where: { ...task, status: { not: 'DONE' }, dueDate: { lt: today } } }),
    ]);
    return { projectsByStatus: Object.fromEntries(projects.map((p) => [p.status, p._count])) as Record<string, number>, tasks, tasksDone: done, taskCompletionPct: rate(done, tasks), overdueTasks: overdue, ownProjectsOnly: !all };
  }

  private async support(u: AuthUser, r: ReturnType<typeof periodRange>) {
    const org = u.organizationId; const now = new Date(); const open = { organizationId: org, status: { in: ['OPEN', 'PENDING', 'ON_HOLD'] } };
    const resolved = (from: Date, to: Date) => this.prisma.deskTicket.count({ where: { organizationId: org, resolvedAt: { gte: from, lt: new Date(to.getTime() + DAY) } } });
    const [openTickets, breached, cur, prev] = await Promise.all([
      this.prisma.deskTicket.count({ where: open }),
      this.prisma.deskTicket.count({ where: { ...open, OR: breachedWhere(this.prisma.deskTicket.fields, now) } }),
      resolved(r.from, r.to), resolved(r.prevFrom, r.prevTo),
    ]);
    return { openTickets, breachedTickets: breached, resolved: pair(cur, prev) };
  }

  private async people(u: AuthUser, today: Date) {
    const org = u.organizationId;
    const [headcount, onLeave] = await Promise.all([
      this.prisma.hrEmployee.count({ where: { organizationId: org, status: 'ACTIVE' } }),
      // Who is away is for HR; everyone else with People access sees headcount only.
      u.permissions.has('people.write') ? this.prisma.hrLeaveRequest.count({ where: { organizationId: org, status: 'APPROVED', startDate: { lte: today }, endDate: { gte: today } } }) : null,
    ]);
    return { headcount, onLeaveToday: onLeave };
  }

  private async stock(u: AuthUser) {
    return this.inventory.stockTotals(u.organizationId);
  }

  /** Plain threshold rules on the figures above, so every item can be checked against its source. */
  private attention(s: { money: Awaited<ReturnType<ExecutiveService['money']>> | null; work: Awaited<ReturnType<ExecutiveService['work']>> | null; support: Awaited<ReturnType<ExecutiveService['support']>> | null; stock: Awaited<ReturnType<ExecutiveService['stock']>> | null }) {
    const out: { kind: string; count: number | null; text: string; href: string }[] = [];
    const add = (kind: string, count: number | null, text: string, href: string) => out.push({ kind, count, text, href });
    const m = s.money;
    if (m?.overdueInvoices) add('overdue_invoices', m.overdueInvoices, 'invoices are past their due date', '/books/invoices');
    if (m && (m.expensesPaise.changePct ?? 0) > 25) add('expense_rise', null, `Expenses are up ${m.expensesPaise.changePct}% on the previous period`, '/books/reports');
    if (m && (m.revenuePaise.changePct ?? 0) < -25) add('revenue_fall', null, `Revenue is down ${Math.abs(m.revenuePaise.changePct!)}% on the previous period`, '/books/reports');
    if (s.work?.overdueTasks) add('overdue_tasks', s.work.overdueTasks, 'project tasks are overdue', '/projects');
    if (s.support?.breachedTickets) add('sla_breach', s.support.breachedTickets, 'open tickets have missed an SLA time', '/desk/tickets');
    if (s.stock?.lowStockProducts) add('low_stock', s.stock.lowStockProducts, 'products are at or below reorder level', '/inventory/stock');
    return out;
  }
}

@ApiTags('executive') @ApiBearerAuth()
@Controller('executive')
export class ExecutiveController {
  constructor(private s: ExecutiveService) {}
  @Get('summary') summary(@CurrentUser() u: AuthUser, @Query() q: ExecutiveQuery) { return this.s.summary(u, q.period); }
}
