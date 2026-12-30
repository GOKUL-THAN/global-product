'use client';
import { Empty, inr } from '@/components/ui';
import { formatNumber } from '@/lib/format';

export interface Point { label: string; value: number }
export interface Result { metric: string; label: string; unit: string; kind: string; from: string | null; to: string | null; bucket: string | null; groupBy: string | null; points: Point[]; total: number }

/** Human formatting by unit. Paise → rupees; minutes → "12h 30m". */
export function fmt(unit: string, v: number): string {
  if (unit === 'paise') return inr(v);
  if (unit === 'minutes') { const m = Math.round(v); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; }
  return Math.round(v * 10) / 10 === v ? formatNumber(v) : v.toFixed(1);
}

export function Chart({ r, type }: { r: Result; type: 'number' | 'bar' | 'line' | 'table' }) {
  if (type === 'number') return <div className="py-2"><div className="text-3xl font-semibold" data-testid="metric-total">{fmt(r.unit, r.total)}</div></div>;
  if (!r.points.length) return <Empty>No data for this selection.</Empty>;
  if (type === 'table') return (
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-faint"><th className="py-1">{r.groupBy ?? 'Period'}</th><th className="py-1 text-right">{r.label}</th></tr></thead>
      <tbody>{r.points.map((p) => <tr key={p.label} className="border-b border-line"><td className="py-1">{p.label}</td><td className="py-1 text-right">{fmt(r.unit, p.value)}</td></tr>)}</tbody>
      <tfoot><tr><td className="py-1 font-medium">Total</td><td className="py-1 text-right font-medium">{fmt(r.unit, r.total)}</td></tr></tfoot></table></div>);
  const max = Math.max(...r.points.map((p) => p.value), 1);
  if (type === 'bar') return (
    <ul className="space-y-1.5 text-sm">{r.points.map((p) => (
      <li key={p.label} className="grid grid-cols-[6rem_1fr_auto] items-center gap-2 sm:grid-cols-[8rem_1fr_6rem]"><span className="truncate" title={p.label}>{p.label}</span>
        <div className="h-4 rounded bg-subtle"><div className="h-4 rounded bg-accent" style={{ width: `${(p.value / max) * 100}%` }} /></div><span className="text-right tabular-nums">{fmt(r.unit, p.value)}</span></li>))}</ul>);
  const W = 600, H = 160, n = r.points.length; const x = (i: number) => (n === 1 ? W / 2 : (i / (n - 1)) * W); const y = (v: number) => H - (v / max) * (H - 10) - 5;
  return (
    <div><svg role="img" aria-label={`${r.label} trend`} viewBox={`0 0 ${W} ${H}`} className="h-40 w-full"><line x1="0" x2={W} y1={H - 5} y2={H - 5} stroke="var(--color-line)" />
      <polyline fill="none" stroke="var(--color-accent)" strokeWidth="2" points={r.points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} />
      {r.points.map((p, i) => <circle key={p.label} cx={x(i)} cy={y(p.value)} r="3" fill="var(--color-accent)"><title>{`${p.label}: ${fmt(r.unit, p.value)}`}</title></circle>)}</svg>
      <div className="flex justify-between text-xs text-faint"><span>{r.points[0].label}</span><span>peak {fmt(r.unit, max)}</span><span>{r.points[n - 1].label}</span></div></div>);
}
