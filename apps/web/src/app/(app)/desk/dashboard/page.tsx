'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { card, ErrorNote, Kpi, Loading, useList } from '@/components/ui';

export default function DeskDashboard() {
  const { data: d, error } = useList(() => api('/desk/dashboard'), []);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!d) return <Loading />;
  return (
    <div className="space-y-6"><h1 className="text-2xl font-semibold">Desk dashboard</h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4"><Kpi label="Open tickets" value={d.open} /><Kpi label="Unassigned" value={d.unassigned} /><Kpi label="Assigned to me" value={d.mine} /><Kpi label="Past SLA target" value={d.breached} /></section>
      <section className="grid gap-4 md:grid-cols-2"><div className={`${card} p-4`}><h2 className="mb-2 font-medium">Open by priority</h2><ul className="text-sm">{['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((p) => <li key={p} className="flex justify-between"><span>{p}</span><span>{d.byPriority[p] ?? 0}</span></li>)}</ul></div>
        <div className={`${card} p-4`}><h2 className="mb-2 font-medium">All tickets by status</h2><ul className="text-sm">{['OPEN', 'PENDING', 'ON_HOLD', 'RESOLVED', 'CLOSED'].map((s) => <li key={s} className="flex justify-between"><span>{s.replace('_', ' ')}</span><span>{d.byStatus[s] ?? 0}</span></li>)}</ul></div></section>
      <Link className="text-accent-text" href="/desk/tickets?view=breached">View tickets past their SLA →</Link>
    </div>
  );
}
