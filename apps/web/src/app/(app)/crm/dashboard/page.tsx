'use client';
import { api } from '@/lib/api';
import { inr, Kpi, useList } from '@/components/ui';

export default function CrmDashboard() {
  const { data: d, error } = useList(() => api('/crm/dashboard'), []);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!d) return <p className="text-slate-500">Loading…</p>;
  const max = Math.max(1, ...d.pipeline.map((p: any) => p.amountPaise));
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">CRM dashboard</h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi label="Leads" value={d.leads} /><Kpi label="Contacts" value={d.contacts} /><Kpi label="Accounts" value={d.accounts} /><Kpi label="Lead conversion" value={`${d.conversionRatePct}%`} />
        <Kpi label={`Open pipeline (${d.openDeals} deals)`} value={inr(d.openPipelinePaise)} /><Kpi label={`Won this month (${d.wonThisMonth})`} value={inr(d.wonThisMonthPaise)} />
        <Kpi label="Overdue activities" value={d.overdueActivities} />
      </section>
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-3 font-medium">Pipeline by stage</h2>
          {d.pipeline.map((p: any) => <div key={p.stage} className="mb-2 text-sm"><div className="flex justify-between"><span>{p.stage} ({p.count})</span><span>{inr(p.amountPaise)}</span></div>
            <div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-indigo-500" style={{ width: `${(p.amountPaise / max) * 100}%` }} /></div></div>)}</div>
        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-3 font-medium">Leads by status</h2>
          {d.leadsByStatus.length ? d.leadsByStatus.map((s: any) => <div key={s.status} className="flex justify-between border-b py-1 text-sm"><span>{s.status}</span><span>{s.count}</span></div>) : <p className="text-sm text-slate-500">No leads yet</p>}
          <h2 className="mb-2 mt-4 font-medium">Leads by source</h2>
          {d.leadsBySource.map((s: any) => <div key={s.source} className="flex justify-between border-b py-1 text-sm"><span>{s.source}</span><span>{s.count}</span></div>)}</div>
      </section>
    </div>
  );
}
