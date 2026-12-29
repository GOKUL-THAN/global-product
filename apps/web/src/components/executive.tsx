'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn2, inr, useList } from '@/components/ui';

interface Pair { current: number; previous: number; changePct: number | null }
interface Summary {
  period: string; from: string; to: string; previousFrom: string; previousTo: string;
  money: null | { revenuePaise: Pair; expensesPaise: Pair; netProfitPaise: Pair; cashPaise: number; receivablesPaise: number; payablesPaise: number; overdueInvoices: number; overduePaise: number; activeCustomers: number; trend: { month: string; revenuePaise: number; expensesPaise: number }[] };
  sales: null | { newLeads: Pair; wonDeals: Pair; wonPaise: Pair; leadConversionPct: number | null; winRatePct: number | null; openDeals: number; pipelinePaise: number; ownRecordsOnly: boolean };
  work: null | { projectsByStatus: Record<string, number>; tasks: number; tasksDone: number; taskCompletionPct: number | null; overdueTasks: number; ownProjectsOnly: boolean };
  support: null | { openTickets: number; breachedTickets: number; resolved: Pair };
  people: null | { headcount: number; onLeaveToday: number | null };
  stock: null | { stockValuePaise: number; lowStockProducts: number };
  attention: { kind: string; count: number | null; text: string; href: string }[];
}

const pct = (v: number | null) => (v === null ? '—' : `${v}%`);
const day = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthName = (s: string) => new Date(`${s}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** `goodWhen` says which direction is good news, so a rise in expenses is not shown as a success. */
function Card({ label, value, href, change, goodWhen = 'up', note }: { label: string; value: React.ReactNode; href: string; change?: Pair; goodWhen?: 'up' | 'down'; note?: string }) {
  const c = change?.changePct;
  return (
    <Link href={href} className="block rounded-lg bg-white p-4 ring-1 ring-slate-200 hover:ring-indigo-400">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-2xl font-semibold">{value}</div>
      {change && <div className={`text-xs ${c === null || c === undefined || c === 0 ? 'text-slate-500' : (c > 0) === (goodWhen === 'up') ? 'text-green-700' : 'text-red-600'}`}>
        {c === null || c === undefined ? 'No earlier figure to compare' : `${c > 0 ? '▲' : c < 0 ? '▼' : '■'} ${Math.abs(c)}% vs previous period`}</div>}
      {note && <div className="text-xs text-slate-500">{note}</div>}
    </Link>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section aria-label={title}><h2 className="mb-2 font-medium">{title}</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div></section>
);

function Trend({ rows }: { rows: NonNullable<Summary['money']>['trend'] }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.revenuePaise, r.expensesPaise]));
  const series = [{ key: 'revenuePaise', name: 'Revenue', fill: 'bg-[#2a78d6] dark:bg-[#3987e5]' }, { key: 'expensesPaise', name: 'Expenses', fill: 'bg-[#eb6834] dark:bg-[#d95926]' }] as const;
  return (
    <section aria-label="Revenue and expenses, last 12 months" className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">Revenue and expenses, last 12 months</h2>
        <ul className="flex gap-3 text-xs text-slate-600">{series.map((s) => <li key={s.key} className="flex items-center gap-1"><span className={`inline-block h-2.5 w-2.5 rounded-sm ${s.fill}`} />{s.name}</li>)}</ul></div>
      <p className="mt-1 text-xs text-slate-500">Tallest bar: {inr(max)}</p>
      <div className="mt-2 flex h-36 items-end gap-1 border-b border-slate-200">
        {rows.map((r) => (
          <div key={r.month} className="flex h-full flex-1 items-end justify-center gap-0.5" title={`${monthName(r.month)}\nRevenue ${inr(r.revenuePaise)}\nExpenses ${inr(r.expensesPaise)}`}>
            {series.map((s) => <div key={s.key} className={`w-full max-w-3 rounded-t ${s.fill}`} style={{ height: `${Math.max(0, (r[s.key] / max) * 100)}%` }} />)}
          </div>))}
      </div>
      <div className="mt-1 flex gap-1 text-[10px] text-slate-500">{rows.map((r, i) => <span key={r.month} className="flex-1 overflow-hidden whitespace-nowrap text-center">{i % 2 ? monthName(r.month) : ''}</span>)}</div>
      <details className="mt-2 text-sm"><summary className="cursor-pointer text-indigo-600">Show as table</summary>
        <table className="mt-2 w-full text-left"><thead className="text-slate-500"><tr><th className="py-1">Month</th><th className="py-1 text-right">Revenue</th><th className="py-1 text-right">Expenses</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.month} className="border-t"><td className="py-1">{monthName(r.month)}</td><td className="py-1 text-right tabular-nums">{inr(r.revenuePaise)}</td><td className="py-1 text-right tabular-nums">{inr(r.expensesPaise)}</td></tr>)}</tbody></table></details>
    </section>
  );
}

export function Executive() {
  const [period, setPeriod] = useState<'month' | 'quarter' | 'year'>('month');
  const s = useList<Summary>(() => api(`/executive/summary?period=${period}`), [period]);
  const d = s.data && s.data.period === period ? s.data : null;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Period" className="flex gap-1">
          {([['month', 'This month'], ['quarter', 'This quarter'], ['year', 'Financial year']] as const).map(([k, label]) =>
            <button key={k} type="button" aria-pressed={period === k} onClick={() => setPeriod(k)} className={period === k ? 'rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white' : btn2}>{label}</button>)}
        </div>
        {d && <p className="text-xs text-slate-500">{day(d.from)} – {day(d.to)}, compared with {day(d.previousFrom)} – {day(d.previousTo)}</p>}
      </div>
      {s.error && <p role="alert" className="text-sm text-red-600">{s.error} <button className="underline" onClick={s.reload}>Try again</button></p>}
      {!d && !s.error && <p className="text-sm text-slate-500">Loading figures…</p>}
      {d && <>
        {d.attention.length > 0 && <section aria-label="Needs attention" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          <h2 className="font-medium">Needs attention</h2>
          <ul className="mt-1 list-disc pl-5">{d.attention.map((a) => <li key={a.kind}><Link className="underline" href={a.href}>{a.count !== null && `${a.count} `}{a.text}</Link></li>)}</ul></section>}
        {d.money && <><Section title="Money">
          <Card label="Revenue" value={inr(d.money.revenuePaise.current)} change={d.money.revenuePaise} href="/books/reports" />
          <Card label="Expenses" value={inr(d.money.expensesPaise.current)} change={d.money.expensesPaise} goodWhen="down" href="/books/reports" />
          <Card label="Net profit" value={inr(d.money.netProfitPaise.current)} change={d.money.netProfitPaise} href="/books/reports" />
          <Card label="Cash and bank" value={inr(d.money.cashPaise)} href="/books/cash-flow" />
          <Card label="Receivables" value={inr(d.money.receivablesPaise)} href="/books/invoices" note={`${d.money.overdueInvoices} overdue, ${inr(d.money.overduePaise)}`} />
          <Card label="Payables" value={inr(d.money.payablesPaise)} href="/books/bills" />
          <Card label="Active customers" value={d.money.activeCustomers} href="/books/customers" note="Invoiced in the last 365 days" />
        </Section><Trend rows={d.money.trend} /></>}
        {d.sales && <Section title={d.sales.ownRecordsOnly ? 'Sales (your records)' : 'Sales'}>
          <Card label="New leads" value={d.sales.newLeads.current} change={d.sales.newLeads} href="/crm/leads" note={`${pct(d.sales.leadConversionPct)} of them converted`} />
          <Card label="Deals won" value={inr(d.sales.wonPaise.current)} change={d.sales.wonPaise} href="/crm/deals" note={`${d.sales.wonDeals.current} deals`} />
          <Card label="Win rate" value={pct(d.sales.winRatePct)} href="/crm/deals" note="Won out of closed deals" />
          <Card label="Open pipeline" value={inr(d.sales.pipelinePaise)} href="/crm/deals" note={`${d.sales.openDeals} open deals`} />
        </Section>}
        {(d.work || d.support || d.people || d.stock) && <Section title="Operations">
          {d.work && <><Card label={d.work.ownProjectsOnly ? 'Your active projects' : 'Active projects'} value={d.work.projectsByStatus.ACTIVE ?? 0} href="/projects" note={`${d.work.projectsByStatus.ON_HOLD ?? 0} on hold, ${d.work.projectsByStatus.COMPLETED ?? 0} completed`} />
            <Card label="Task completion" value={pct(d.work.taskCompletionPct)} href="/projects" note={`${d.work.tasksDone} of ${d.work.tasks} done, ${d.work.overdueTasks} overdue`} /></>}
          {d.support && <Card label="Open tickets" value={d.support.openTickets} href="/desk/tickets" note={`${d.support.breachedTickets} past SLA, ${d.support.resolved.current} resolved this period`} />}
          {d.people && <Card label="Active employees" value={d.people.headcount} href="/people/directory" note={d.people.onLeaveToday === null ? undefined : `${d.people.onLeaveToday} on leave today`} />}
          {d.stock && <Card label="Stock value" value={inr(d.stock.stockValuePaise)} href="/inventory/stock" note={`${d.stock.lowStockProducts} at or below reorder level`} />}
        </Section>}
      </>}
    </div>
  );
}
