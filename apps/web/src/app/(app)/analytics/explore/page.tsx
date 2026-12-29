'use client';
import { downloadFile } from '@/lib/download';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, session } from '@/lib/api';
import { btn, btn2, errMsg, FormModal, inputCls, useList } from '@/components/ui';
import { Chart, Result } from '@/components/charts';
import { useMe } from '@/lib/me';

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const today = () => new Date().toISOString().slice(0, 10);
const ago = (n: number) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);

function Explore() {
  const sp = useSearchParams(); const me = useMe(); const can = (p: string) => me.permissions.includes(p);
  const { data: cat, error: catErr } = useList<any[]>(() => api('/analytics/catalog'), []);
  const [metric, setMetric] = useState(sp.get('metric') ?? ''); const [view, setView] = useState('trend'); const [groupBy, setGroupBy] = useState('');
  const [bucket, setBucket] = useState(''); const [from, setFrom] = useState(ago(29)); const [to, setTo] = useState(today());
  const [res, setRes] = useState<Result | null>(null); const [err, setErr] = useState(''); const [save, setSave] = useState(false); const [msg, setMsg] = useState('');
  const m = cat?.find((x) => x.key === metric);
  useEffect(() => { if (cat && !m && cat.length) setMetric(cat[0].key); }, [cat, m]);
  useEffect(() => { if (m?.kind === 'snapshot') setView('breakdown'); }, [m]);
  const qs = () => { const p = new URLSearchParams({ metric }); if (m?.kind === 'series') { p.set('from', from); p.set('to', to); } if (view === 'breakdown' && groupBy) p.set('groupBy', groupBy); else if (m?.kind === 'series' && bucket) p.set('bucket', bucket); return p.toString(); };
  useEffect(() => {
    if (!m) return; if (view === 'breakdown' && !groupBy && m.kind === 'snapshot') { setGroupBy(m.groups[0] ?? ''); return; }
    let live = true; api(`/analytics/query?${qs()}`).then((r) => live && (setRes(r), setErr(''))).catch((e) => live && setErr(errMsg(e)));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metric, view, groupBy, bucket, from, to, m?.kind]);
  async function exportCsv() {
    setMsg('');
    const r = await fetch(`${BASE}/analytics/export?${qs()}`, { headers: { Authorization: `Bearer ${session.access}` } });
    if (!r.ok) { setErr('Export failed'); return; }
    const url = URL.createObjectURL(await r.blob()); const a = document.createElement('a'); a.href = url; a.download = `${metric}.csv`; a.click(); URL.revokeObjectURL(url); setMsg('CSV downloaded.');
  }
  if (catErr) return <p role="alert" className="text-red-600">{catErr}</p>;
  if (!cat) return <p className="text-slate-500">Loading…</p>;
  const groups: string[] = m?.groups ?? [];
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Explore metrics</h1>
      <div className="flex flex-wrap items-end gap-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <label className="text-sm">Metric<select aria-label="Metric" className={`${inputCls} block`} value={metric} onChange={(e) => { setMetric(e.target.value); setGroupBy(''); setBucket(''); setView('trend'); }}>{cat.map((c) => <option key={c.key} value={c.key}>{c.product} · {c.label}</option>)}</select></label>
        {m?.kind === 'series' && <label className="text-sm">View<select aria-label="View" className={`${inputCls} block`} value={view} onChange={(e) => { setView(e.target.value); setGroupBy(e.target.value === 'breakdown' ? groups[0] ?? '' : ''); }}><option value="trend">Trend over time</option>{groups.length > 0 && <option value="breakdown">Breakdown</option>}</select></label>}
        {view === 'breakdown' && <label className="text-sm">Group by<select aria-label="Group by" className={`${inputCls} block`} value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>{groups.map((g) => <option key={g}>{g}</option>)}</select></label>}
        {m?.kind === 'series' && view === 'trend' && <label className="text-sm">Interval<select aria-label="Interval" className={`${inputCls} block`} value={bucket} onChange={(e) => setBucket(e.target.value)}><option value="">Auto</option><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select></label>}
        {m?.kind === 'series' && <><label className="text-sm">From<input aria-label="From" type="date" className={`${inputCls} block`} value={from} onChange={(e) => setFrom(e.target.value)} /></label><label className="text-sm">To<input aria-label="To" type="date" className={`${inputCls} block`} value={to} onChange={(e) => setTo(e.target.value)} /></label></>}
        {m?.scope === 'own' && <span className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">Showing only your own records</span>}
      </div>
      {err && <p role="alert" className="text-red-600">{err}</p>}{msg && <p role="status" className="text-green-700">{msg}</p>}
      {res && !err && <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <div className="mb-2 flex items-center justify-between"><h2 className="font-medium">{res.label}{res.from && ` · ${res.from} to ${res.to}`}</h2><div className="flex gap-2"><button className={btn2} onClick={exportCsv}>Export CSV</button><button className={btn2} onClick={() => downloadFile(`/analytics/export.pdf?${qs()}`, 'report.pdf').catch((e) => alert(errMsg(e)))}>Export PDF</button><button className={btn} onClick={() => setSave(true)}>Add to dashboard</button></div></div>
        <div className="mb-3"><Chart r={res} type="number" /></div>
        {res.points.length > 0 && <><Chart r={res} type={res.groupBy ? 'bar' : 'line'} /><details className="mt-4"><summary className="cursor-pointer text-sm text-slate-600">Show data table</summary><div className="mt-2"><Chart r={res} type="table" /></div></details></>}
        {res.points.length === 0 && <Chart r={res} type="bar" />}
      </div>}
      {save && <AddToDashboard onClose={() => setSave(false)} onDone={(n) => { setSave(false); setMsg(`Added to "${n}".`); }} spec={{ metric, groupBy: view === 'breakdown' ? groupBy : undefined, bucket: view === 'trend' && m?.kind === 'series' && bucket ? bucket : undefined, rangeDays: Math.max(7, Math.round((Date.parse(to) - Date.parse(from)) / 86400e3) + 1), type: view === 'breakdown' ? 'bar' : m?.kind === 'snapshot' ? 'bar' : 'line', title: res?.label ?? metric }} canShare={can('analytics.write')} />}
    </div>
  );
}

function AddToDashboard({ spec, onClose, onDone, canShare }: { spec: any; onClose: () => void; onDone: (name: string) => void; canShare: boolean }) {
  const { data: list } = useList<any[]>(() => api('/analytics/dashboards'), []); const mine = (list ?? []).filter((d) => d.mine);
  return <FormModal title="Add to dashboard" submitLabel="Add" onClose={onClose}
    fields={[{ name: 'title', label: 'Widget title', required: true }, { name: 'type', label: 'Display as', type: 'select', required: true, options: [{ value: spec.groupBy || spec.type === 'bar' ? 'bar' : 'line', label: 'Chart' }, { value: 'number', label: 'Single number' }, { value: 'table', label: 'Table' }] } as any,
      { name: 'dashboardId', label: 'Dashboard', type: 'select', required: true, options: [{ value: 'new', label: '+ New dashboard' }, ...mine.map((d) => ({ value: d.id, label: d.name }))] } as any, { name: 'name', label: 'New dashboard name (if creating)' }]}
    initial={{ title: spec.title, type: spec.groupBy || spec.type === 'bar' ? 'bar' : 'line', dashboardId: 'new' }}
    onSubmit={async (v) => {
      const widget = { title: v.title, metric: spec.metric, type: v.type, rangeDays: spec.rangeDays, bucket: spec.bucket, groupBy: spec.groupBy };
      if (v.dashboardId === 'new') { if (!v.name || v.name.length < 2) throw new Error('Enter a name for the new dashboard'); await api('/analytics/dashboards', { method: 'POST', body: JSON.stringify({ name: v.name, widgets: [widget] }) }); onDone(v.name); }
      else { const d = await api(`/analytics/dashboards/${v.dashboardId}`); const widgets = [...d.widgets.map(({ title, metric, type, rangeDays, bucket, groupBy }: any) => ({ title, metric, type, rangeDays, bucket, groupBy })), widget]; await api(`/analytics/dashboards/${v.dashboardId}`, { method: 'PATCH', body: JSON.stringify({ widgets }) }); onDone(d.name); }
    }} />;
}

export default function Page() { return <Suspense fallback={<p className="text-slate-500">Loading…</p>}><Explore /></Suspense>; }
