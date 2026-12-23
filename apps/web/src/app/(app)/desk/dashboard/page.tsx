'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Kpi, useList } from '@/components/ui';

export default function DeskDashboard() {
  const { data: d, error } = useList(() => api('/desk/dashboard'), []);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!d) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-6"><h1 className="text-2xl font-semibold">Desk dashboard</h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4"><Kpi label="Open tickets" value={d.open} /><Kpi label="Unassigned" value={d.unassigned} /><Kpi label="Assigned to me" value={d.mine} /><Kpi label="Past SLA target" value={d.breached} /></section>
      <section className="grid gap-4 md:grid-cols-2"><div className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-2 font-medium">Open by priority</h2><ul className="text-sm">{['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((p) => <li key={p} className="flex justify-between"><span>{p}</span><span>{d.byPriority[p] ?? 0}</span></li>)}</ul></div>
        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-2 font-medium">All tickets by status</h2><ul className="text-sm">{['OPEN', 'PENDING', 'ON_HOLD', 'RESOLVED', 'CLOSED'].map((s) => <li key={s} className="flex justify-between"><span>{s.replace('_', ' ')}</span><span>{d.byStatus[s] ?? 0}</span></li>)}</ul></div></section>
      <Link className="text-indigo-600" href="/desk/tickets?view=breached">View tickets past their SLA →</Link>
    </div>
  );
}
