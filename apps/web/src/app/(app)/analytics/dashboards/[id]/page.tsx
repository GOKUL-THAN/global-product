'use client';
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, ApiError, post } from '@/lib/api';
import { btn2, errMsg, useList } from '@/components/ui';
import { Chart } from '@/components/charts';
import { useMe } from '@/lib/me';

export default function DashboardView() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const me = useMe(); const can = (p: string) => me.permissions.includes(p);
  const { data: d, error, reload } = useList<any>(() => api(`/analytics/dashboards/${id}`), [id]); const [err, setErr] = useState('');
  async function run(fn: () => Promise<unknown>) { setErr(''); try { await fn(); } catch (e) { setErr(e instanceof ApiError ? e.message : errMsg(e)); } }
  const schedules = useList<any[]>(() => api('/analytics/schedules'), [id]); const schedule = schedules.data?.find((s) => s.dashboardId === id);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!d) return <p className="text-slate-500">Loading…</p>;
  const patch = (body: any) => run(async () => { await api(`/analytics/dashboards/${id}`, { method: 'PATCH', body: JSON.stringify(body) }); reload(); });
  const clean = (ws: any[]) => ws.map(({ title, metric, type, rangeDays, bucket, groupBy }) => ({ title, metric, type, rangeDays, bucket, groupBy }));
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{d.name}</h1>
      <div className="flex items-center gap-2 print:hidden"><button className={btn2} onClick={() => window.print()}>Print or save as PDF</button>
        <select aria-label="Email this dashboard" className="rounded border border-slate-300 px-2 py-1 text-sm" value={schedule?.frequency ?? ''} onChange={(e) => run(async () => { if (e.target.value) await post('/analytics/schedules', { dashboardId: id, frequency: e.target.value }); else if (schedule) await api(`/analytics/schedules/${schedule.id}`, { method: 'DELETE' }); schedules.reload(); })}>
          <option value="">Not emailed</option><option value="DAILY">Email me daily</option><option value="WEEKLY">Email me weekly</option><option value="MONTHLY">Email me monthly</option></select></div>
      {d.mine && <div className="flex gap-2">
        {can('analytics.write') && <button className={btn2} onClick={() => patch({ shared: !d.shared })}>{d.shared ? 'Make private' : 'Share with organization'}</button>}
        <button className={btn2} onClick={() => { if (confirm(`Delete dashboard "${d.name}"?`)) run(async () => { await api(`/analytics/dashboards/${id}`, { method: 'DELETE' }); router.push('/analytics/dashboards'); }); }}>Delete</button></div>}</div>
      {!d.mine && <p className="text-sm text-slate-500">Shared with you. Widgets from products you cannot access are hidden.</p>}
      {err && <p role="alert" className="text-red-600">{err}</p>}
      <div className="grid gap-4 md:grid-cols-2">{d.widgets.map((w: any, i: number) => (
        <section key={i} className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><div className="mb-2 flex items-center justify-between"><h2 className="font-medium">{w.title}</h2>
          {d.mine && d.widgets.length > 1 && <button aria-label={`Remove ${w.title}`} className="text-xs text-slate-500 hover:text-red-600" onClick={() => patch({ widgets: clean(d.widgets.filter((_: any, j: number) => j !== i)) })}>Remove</button>}</div>
          {w.allowed ? <Chart r={w.result} type={w.type} /> : <p className="text-sm text-slate-500">You do not have access to this metric.</p>}</section>))}</div>
    </div>
  );
}
