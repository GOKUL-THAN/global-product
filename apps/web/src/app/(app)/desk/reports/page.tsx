'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { inputCls, Kpi, useList } from '@/components/ui';

const mins = (m: number | null) => (m === null ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`);
const pct = (p: number | null) => (p === null ? '—' : `${p}%`);
export default function DeskReports() {
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10)); const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const { data: r, error } = useList(() => api(`/desk/reports/summary?from=${from}&to=${to}`), [from, to]);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Desk reports</h1>
      <div className="flex gap-2"><input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' max-w-[10rem]'} /><input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' max-w-[10rem]'} /></div>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {r && <><section className="grid grid-cols-2 gap-4 md:grid-cols-3"><Kpi label="Tickets created" value={r.created} /><Kpi label="Resolved" value={r.resolved} /><Kpi label="Avg first response" value={mins(r.avgFirstResponseMinutes)} /><Kpi label="Avg resolution" value={mins(r.avgResolutionMinutes)} /><Kpi label="First-response SLA met" value={pct(r.firstResponseSlaMetPct)} /><Kpi label="Resolution SLA met" value={pct(r.resolutionSlaMetPct)} /></section>
        <section className="max-w-md rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-2 font-medium">Resolved by agent</h2>{!r.resolvedByAgent.length ? <p className="text-sm text-slate-500">Nothing resolved in this period.</p> : <ul className="text-sm">{r.resolvedByAgent.map((a: any) => <li key={a.userId} className="flex justify-between"><span>{a.name}</span><span>{a.resolved}</span></li>)}</ul>}</section></>}
    </div>
  );
}
