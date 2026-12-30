'use client';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, card, Empty, errMsg, ErrorNote, inputCls, Loading, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { formatNumber, inr } from '@/lib/format';

const show = (unit: string, v: number) => (unit === 'paise' ? inr(v) : formatNumber(v));

function Values({ id, unit }: { id: string; unit: string }) {
  const r = useList<any>(() => api(`/analytics/metrics/${id}/query`), [id]);
  if (r.error) return <ErrorNote>{r.error}</ErrorNote>;
  if (!r.data) return <Loading />;
  return <div className="text-sm"><p className="text-2xl font-semibold">{show(unit, r.data.total)}</p>
    {r.data.points.length > 0 && <details><summary className="cursor-pointer text-muted">By period</summary><ul>{r.data.points.filter((p: any) => p.value !== 0).map((p: any) => <li key={p.label}>{p.label}: {show(unit, p.value)}</li>)}</ul></details>}</div>;
}

export default function CustomMetrics() {
  const canShare = useMe().permissions.includes('analytics.write');
  const catalog = useList<any[]>(() => api('/analytics/catalog'), []);
  const list = useList<any[]>(() => api('/analytics/metrics'), []);
  const [name, setName] = useState(''); const [a, setA] = useState(''); const [op, setOp] = useState('-'); const [b, setB] = useState(''); const [expr, setExpr] = useState(''); const [unit, setUnit] = useState('count'); const [shared, setShared] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { setExpr(b ? `a ${op} b` : 'a'); }, [op, b]);
  const first = catalog.data?.find((m) => m.key === a);
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); list.reload(); } catch (e) { setErr(errMsg(e)); } };
  const pick = (label: string, value: string, set: (v: string) => void, required: boolean) => <label className="block text-sm">{label}<select required={required} className={inputCls} value={value} onChange={(e) => { set(e.target.value); if (label === 'Metric a') setUnit(catalog.data?.find((m) => m.key === e.target.value)?.unit ?? 'count'); }}>
    <option value="">{required ? 'Choose…' : 'None'}</option>{catalog.data?.filter((m) => required || !first || m.kind === first.kind).map((m) => <option key={m.key} value={m.key}>{m.product} · {m.label}</option>)}</select></label>;
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Custom metrics</h1>
      <form className={`${card} grid gap-3 p-4 md:grid-cols-3`} onSubmit={(e) => { e.preventDefault(); run(async () => { await post('/analytics/metrics', { name, expression: expr, inputs: { a, ...(b && { b }) }, unit, shared }); setName(''); }); }}>
        <label className="block text-sm">Name<input required minLength={2} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {pick('Metric a', a, setA, true)}{pick('Metric b', b, setB, false)}
        <label className="block text-sm">Operation<select className={inputCls} value={op} disabled={!b} onChange={(e) => setOp(e.target.value)}>{['+', '-', '*', '/'].map((o) => <option key={o}>{o}</option>)}</select></label>
        <label className="block text-sm">Formula<input required className={inputCls} value={expr} onChange={(e) => setExpr(e.target.value)} /></label>
        <label className="block text-sm">Unit<select className={inputCls} value={unit} onChange={(e) => setUnit(e.target.value)}>{['count', 'paise', 'minutes', 'hours', 'ratio'].map((u) => <option key={u} value={u}>{u === 'paise' ? 'rupees' : u}</option>)}</select></label>
        {canShare && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />Share with organization</label>}
        <button className={btn}>Create metric</button>
      </form>
      <ErrorNote>{err || catalog.error}</ErrorNote>
      <div className="grid gap-4 md:grid-cols-2">{list.data?.map((m) => <section key={m.id} className={`${card} min-w-0 space-y-1 break-words p-4`}>
        <div className="flex justify-between gap-2"><h2 className="font-medium">{m.name}</h2>{m.mine && <button className={btn2} onClick={() => run(() => api(`/analytics/metrics/${m.id}`, { method: 'DELETE' }))}>Delete</button>}</div>
        <p className="text-xs text-faint">{m.expression} — {Object.entries(m.inputs).map(([k, v]) => `${k} = ${v}`).join(', ')} · last 30 days</p>
        <Values id={m.id} unit={m.unit} /></section>)}</div>
      {list.data?.length === 0 && <Empty>None yet.</Empty>}
    </div>
  );
}
