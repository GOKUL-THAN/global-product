'use client';
import { api } from '@/lib/api';
import { inr, Kpi, useList } from '@/components/ui';

export default function BooksDashboard() {
  const { data: d, error } = useList(() => api('/books/dashboard'), []);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!d) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-6"><h1 className="text-2xl font-semibold">Books dashboard</h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi label="Receivables" value={inr(d.receivablesPaise)} /><Kpi label="Payables" value={inr(d.payablesPaise)} /><Kpi label="Cash & bank" value={inr(d.cashPaise)} />
        <Kpi label={`Overdue (${d.overdueInvoices} invoices)`} value={inr(d.overduePaise)} />
        <Kpi label="Income this month" value={inr(d.incomeThisMonthPaise)} /><Kpi label="Expenses this month" value={inr(d.expensesThisMonthPaise)} /><Kpi label="Net profit this month" value={inr(d.netProfitThisMonthPaise)} /></section></div>
  );
}
