import { Controller, ForbiddenException, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { inrText, orgDate } from '../common/time';
import { AccessService } from '../common/access.service';
import { CurrentUser } from '../common/guards';
import type { AuthUser } from '../common/auth.types';

export class ForecastQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(52) weeks?: number;
}

const DAY = 86400e3;
const day = (d: Date) => d.toISOString().slice(0, 10);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Forecasts and warnings worked out from the organization's own records with plain, explainable rules (no model is
 * trained). Every row says why it is there. Each report needs the product it reads from.
 */
@Injectable()
export class InsightsService {
  constructor(private prisma: PrismaService, private access: AccessService) {}

  private async need(u: AuthUser, product: string, permission = `${product}.read`) {
    const has = (await this.access.productsFor(u.id, u.organizationId)).some((p) => p.key === product);
    if (!has || !u.permissions.has(permission)) throw new ForbiddenException(`This needs ${product} access`);
  }

  /** Average days each customer has paid after the due date, from fully paid invoices. */
  private async payHistory(org: string) {
    const paid = await this.prisma.booksInvoice.findMany({
      where: { organizationId: org, status: 'PAID' },
      select: { customerId: true, dueDate: true, payments: { select: { date: true } } },
      orderBy: { dueDate: 'desc' }, take: 5000,
    });
    const by = new Map<string, number[]>();
    for (const i of paid) {
      if (!i.payments.length) continue;
      const last = Math.max(...i.payments.map((p) => p.date.getTime()));
      const list = by.get(i.customerId) ?? [];
      list.push(Math.round((last - i.dueDate.getTime()) / DAY));
      by.set(i.customerId, list);
    }
    return new Map([...by].map(([id, xs]) => [id, { invoices: xs.length, avgLate: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), lateShare: xs.filter((x) => x > 0).length / xs.length }]));
  }

  private openInvoices(org: string) {
    return this.prisma.booksInvoice.findMany({
      where: { organizationId: org, status: { in: ['SENT', 'PARTIAL'] } },
      include: { customer: { select: { name: true } } }, orderBy: { dueDate: 'asc' }, take: 2000,
    });
  }

  async latePayments(u: AuthUser) {
    await this.need(u, 'books');
    const [open, history] = await Promise.all([this.openInvoices(u.organizationId), this.payHistory(u.organizationId)]);
    const today = (await orgDate(this.prisma, u.organizationId)).getTime();
    return open.map((i) => {
      const h = history.get(i.customerId);
      const overdueDays = Math.max(0, Math.round((today - i.dueDate.getTime()) / DAY));
      const score = Math.min(100, Math.round((overdueDays > 0 ? 40 + Math.min(40, overdueDays) : 0) + (h ? h.lateShare * 40 + Math.min(20, Math.max(0, h.avgLate)) : 10)));
      const why = [
        overdueDays ? `${overdueDays} days overdue` : `due ${day(i.dueDate)}`,
        h ? `${Math.round(h.lateShare * 100)}% of ${h.invoices} paid invoices were late` : 'no payment history yet',
      ].join('; ');
      return { id: i.id, number: i.number, customer: i.customer.name, outstandingPaise: Number(i.totalPaise - i.paidPaise - i.creditedPaise), dueDate: day(i.dueDate), score, risk: score >= 60 ? 'HIGH' : score >= 30 ? 'MEDIUM' : 'LOW', why };
    }).filter((r) => r.outstandingPaise > 0).sort((a, b) => b.score - a.score || b.outstandingPaise - a.outstandingPaise).slice(0, 100);
  }

  /** Bank and cash today, plus open invoices (when each customer usually pays), minus open bills and payroll. */
  async cashFlow(u: AuthUser, q: ForecastQuery) {
    await this.need(u, 'books');
    const org = u.organizationId, weeks = q.weeks ?? 13, today = await orgDate(this.prisma, u.organizationId);
    const [cash, invoices, history, bills, payroll] = await Promise.all([
      this.prisma.booksJournalLine.aggregate({ where: { account: { organizationId: org, systemKey: { in: ['BANK', 'CASH'] } } }, _sum: { debitPaise: true, creditPaise: true } }),
      this.openInvoices(org), this.payHistory(org),
      this.prisma.booksBill.findMany({ where: { organizationId: org, status: { in: ['OPEN', 'PARTIAL'] } }, take: 2000 }),
      this.prisma.hrPayrollRun.findFirst({ where: { organizationId: org, status: 'FINALIZED' }, orderBy: { month: 'desc' } }),
    ]);
    const opening = Number((cash._sum.debitPaise ?? 0n) - (cash._sum.creditPaise ?? 0n));
    const rows = Array.from({ length: weeks }, (_, i) => ({ weekStarting: day(new Date(today.getTime() + i * 7 * DAY)), inPaise: 0, outPaise: 0, balancePaise: 0 }));
    const put = (when: number, amount: number, side: 'inPaise' | 'outPaise') => {
      const i = Math.max(0, Math.floor((when - today.getTime()) / (7 * DAY)));
      if (i < weeks && amount > 0) rows[i][side] += amount;
    };
    for (const i of invoices) {
      const late = Math.max(0, history.get(i.customerId)?.avgLate ?? 0);
      put(Math.max(today.getTime(), i.dueDate.getTime() + late * DAY), Number(i.totalPaise - i.paidPaise - i.creditedPaise), 'inPaise');
    }
    for (const b of bills) put(b.dueDate.getTime(), Number(b.totalPaise - b.paidPaise - b.creditedPaise), 'outPaise');
    if (payroll && u.permissions.has('books.admin')) {
      const end = today.getTime() + weeks * 7 * DAY;
      for (let m = 0; ; m++) {
        const payday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + m + 1, 0);
        if (payday >= end) break;
        put(payday, Number(payroll.totalNetPaise), 'outPaise');
      }
    }
    let balance = opening;
    for (const r of rows) r.balancePaise = balance += r.inPaise - r.outPaise;
    return {
      openingPaise: opening, weeks: rows, lowestPaise: Math.min(opening, ...rows.map((r) => r.balancePaise)),
      assumptions: ['Open invoices arrive on their due date plus the customer’s average delay', 'Open bills are paid on their due date', payroll && u.permissions.has('books.admin') ? 'The last finalized payroll repeats at each month end' : 'Payroll is not included', 'New sales and purchases are not included'],
    };
  }

  /** Products that will run out soon, from what left stock in the last 90 days. */
  async restock(u: AuthUser) {
    await this.need(u, 'inventory');
    const org = u.organizationId, since = new Date(Date.now() - 90 * DAY);
    const [moves, levels, products] = await Promise.all([
      this.prisma.invMove.groupBy({ by: ['productId'], where: { organizationId: org, type: 'ISSUE', createdAt: { gte: since } }, _sum: { qtyDelta: true }, _min: { createdAt: true } }),
      this.prisma.invStockLevel.groupBy({ by: ['productId'], where: { organizationId: org }, _sum: { qty: true } }),
      this.prisma.invProduct.findMany({ where: { organizationId: org, deletedAt: null, isActive: true }, select: { id: true, sku: true, name: true, reorderLevel: true, reorderQty: true } }),
    ]);
    return products.map((p) => {
      const m = moves.find((x) => x.productId === p.id);
      const used = Math.abs(m?._sum.qtyDelta ?? 0);
      // A product only a week old is not averaged over the whole 90 days.
      const span = m?._min.createdAt ? Math.min(90, Math.max(7, Math.ceil((Date.now() - m._min.createdAt.getTime()) / DAY))) : 90;
      const perDay = used / span;
      const onHand = levels.find((x) => x.productId === p.id)?._sum.qty ?? 0;
      const daysLeft = perDay ? Math.floor(onHand / perDay) : null;
      const suggestedQty = Math.max(0, Math.ceil(perDay * 30) + p.reorderLevel - onHand, onHand <= p.reorderLevel && p.reorderLevel > 0 ? p.reorderQty : 0);
      const why = perDay ? `${used} used in ${span} days (${perDay.toFixed(2)} a day); ${onHand} on hand` : `no recent use; ${onHand} on hand, reorder level ${p.reorderLevel}`;
      return { id: p.id, sku: p.sku, name: p.name, onHand, daysLeft, suggestedQty, why };
    }).filter((r) => r.suggestedQty > 0).sort((a, b) => (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9)).slice(0, 100);
  }

  /** Open deals ranked by a likelihood built from the stage, how the owner's past deals went and recent activity. */
  async deals(u: AuthUser) {
    await this.need(u, 'crm');
    const org = u.organizationId;
    const hidden = !u.permissions.has('crm.admin') && (await this.prisma.crmSettings.findUnique({ where: { organizationId: org } }))?.privateRecords;
    const [open, closed] = await Promise.all([
      this.prisma.crmDeal.findMany({ where: { organizationId: org, deletedAt: null, stage: { notIn: ['WON', 'LOST'] }, ...(hidden ? { ownerId: u.id } : {}) }, take: 500 }),
      this.prisma.crmDeal.groupBy({ by: ['ownerId', 'stage'], where: { organizationId: org, deletedAt: null, stage: { in: ['WON', 'LOST'] } }, _count: true }),
    ]);
    const activity = await this.prisma.crmActivity.groupBy({ by: ['entityId'], where: { organizationId: org, entity: 'deal', entityId: { in: open.map((d) => d.id) } }, _max: { createdAt: true } });
    const rate = (owner: string | null) => {
      const mine = closed.filter((c) => c.ownerId === owner);
      const total = mine.reduce((n, c) => n + c._count, 0);
      return total >= 3 ? (mine.find((c) => c.stage === 'WON')?._count ?? 0) / total : null;
    };
    const today = (await orgDate(this.prisma, org)).getTime();
    return open.map((d) => {
      const why = [`stage probability ${d.probability}%`];
      let score = d.probability;
      const r = rate(d.ownerId);
      if (r !== null) { score = (score + r * 100) / 2; why.push(`owner wins ${Math.round(r * 100)}% of closed deals`); }
      const last = activity.find((a) => a.entityId === d.id)?._max.createdAt ?? d.createdAt;
      const quiet = Math.floor((Date.now() - last.getTime()) / DAY);
      if (quiet > 14) { score -= Math.min(25, quiet - 14); why.push(`no activity for ${quiet} days`); }
      if (d.expectedClose && d.expectedClose.getTime() < today) { score -= 15; why.push('expected close date has passed'); }
      const likelihood = Math.max(1, Math.min(99, Math.round(score)));
      return { id: d.id, name: d.name, stage: d.stage, amountPaise: Number(d.amountPaise), likelihood, weightedPaise: Math.round((Number(d.amountPaise) * likelihood) / 100), why: why.join('; ') };
    }).sort((a, b) => b.weightedPaise - a.weightedPaise).slice(0, 100);
  }

  /** Subscriptions that show a sign of leaving. */
  async churn(u: AuthUser) {
    await this.need(u, 'billing');
    const org = u.organizationId;
    const subs = await this.prisma.billSubscription.findMany({ where: { organizationId: org, status: { in: ['ACTIVE', 'PAUSED'] } }, include: { plan: { select: { name: true } } }, take: 1000 });
    const [overdue, parties] = await Promise.all([
      this.prisma.booksInvoice.groupBy({ by: ['customerId'], where: { organizationId: org, status: { in: ['SENT', 'PARTIAL'] }, dueDate: { lt: await orgDate(this.prisma, org) } }, _count: true }),
      this.prisma.booksParty.findMany({ where: { organizationId: org, id: { in: subs.map((s) => s.customerId) } }, select: { id: true, name: true } }),
    ]);
    return subs.map((s) => {
      const why: string[] = [];
      let score = 0;
      if (s.cancelRequestedAt) { score += 70; why.push('the customer asked to cancel'); }
      if (s.status === 'PAUSED') { score += 30; why.push('paused'); }
      const late = overdue.find((o) => o.customerId === s.customerId)?._count ?? 0;
      if (late) { score += Math.min(40, late * 20); why.push(`${late} overdue invoice(s)`); }
      if (s.lastError) { score += 20; why.push('the last billing run failed'); }
      return { id: s.id, code: s.code, customer: parties.find((p) => p.id === s.customerId)?.name ?? '', plan: s.plan.name, score: Math.min(100, score), why: why.join('; ') };
    }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
  }

  /** Likely double entries and unusually large vendor bills, for a person to check. */
  async anomalies(u: AuthUser) {
    await this.need(u, 'books');
    const org = u.organizationId;
    const bills = await this.prisma.booksBill.findMany({ where: { organizationId: org, status: { not: 'VOID' } }, include: { vendor: { select: { name: true } } }, orderBy: { issueDate: 'desc' }, take: 3000 });
    const out: { id: string; kind: string; href: string; detail: string }[] = [];
    const byVendor = new Map<string, typeof bills>();
    for (const b of bills) byVendor.set(b.vendorId, [...(byVendor.get(b.vendorId) ?? []), b]);
    for (const list of byVendor.values()) {
      const usual = median(list.map((b) => Number(b.totalPaise)));
      list.forEach((b, i) => {
        const twin = list.slice(i + 1).find((o) => (b.vendorRef && o.vendorRef?.toLowerCase() === b.vendorRef.toLowerCase()) || (o.totalPaise === b.totalPaise && Math.abs(o.issueDate.getTime() - b.issueDate.getTime()) <= 30 * DAY));
        if (twin) out.push({ id: b.id, kind: 'Possible duplicate bill', href: `/books/bills/${b.id}`, detail: `${b.vendor.name}: ${inrText(b.totalPaise)} on ${day(b.issueDate)} looks like the bill of ${day(twin.issueDate)}` });
        if (list.length >= 5 && usual > 0 && Number(b.totalPaise) > 3 * usual) out.push({ id: `${b.id}-large`, kind: 'Unusually large bill', href: `/books/bills/${b.id}`, detail: `${b.vendor.name}: ${(Number(b.totalPaise) / usual).toFixed(1)} times their usual amount` });
      });
    }
    if (u.permissions.has('expense.admin')) {
      const lines = await this.prisma.expLine.findMany({ where: { organizationId: org, claim: { status: { not: 'REJECTED' } } }, include: { claim: { select: { id: true, code: true, userId: true } } }, orderBy: { date: 'desc' }, take: 3000 });
      const seen = new Map<string, (typeof lines)[number]>();
      for (const l of lines) {
        const key = `${l.claim.userId}|${l.amountPaise}|${day(l.date)}`;
        const first = seen.get(key);
        if (first) out.push({ id: l.id, kind: 'Possible duplicate expense', href: `/expense/claims/${l.claim.id}`, detail: `${l.claim.code} and ${first.claim.code}: the same amount on ${day(l.date)} by one person` });
        else seen.set(key, l);
      }
    }
    return out.slice(0, 100);
  }
}

@ApiTags('insights') @ApiBearerAuth()
@Controller('insights')
export class InsightsController {
  constructor(private s: InsightsService) {}
  @Get('cash-flow') cashFlow(@CurrentUser() u: AuthUser, @Query() q: ForecastQuery) { return this.s.cashFlow(u, q); }
  @Get('late-payments') late(@CurrentUser() u: AuthUser) { return this.s.latePayments(u); }
  @Get('restock') restock(@CurrentUser() u: AuthUser) { return this.s.restock(u); }
  @Get('deals') deals(@CurrentUser() u: AuthUser) { return this.s.deals(u); }
  @Get('churn') churn(@CurrentUser() u: AuthUser) { return this.s.churn(u); }
  @Get('anomalies') anomalies(@CurrentUser() u: AuthUser) { return this.s.anomalies(u); }
}
