'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useList } from '@/components/ui';
import { fmt } from '@/components/charts';

export default function AnalyticsOverview() {
  const { data, error } = useList(() => api('/analytics/overview'), []);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading…</p>;
  const groups: Record<string, any[]> = {};
  for (const c of data.cards) (groups[c.product] ??= []).push(c);
  return (
    <div className="space-y-6"><h1 className="text-2xl font-semibold">Analytics overview</h1>
      <p className="text-sm text-slate-500">Last 30 days ({data.period.from} to {data.period.to}) compared with the 30 days before. Current-state figures (pipeline, receivables, stock, open tickets, headcount) are as of today. You only see products you have access to.</p>
      {data.cards.length === 0 && <p className="text-slate-500">No metrics are available to you yet.</p>}
      {Object.entries(groups).map(([product, cards]) => (
        <section key={product}><h2 className="mb-2 text-xs font-medium uppercase text-slate-400">{product}</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{cards.map((c) => (
            <Link key={c.key} href={`/analytics/explore?metric=${c.key}`} className="rounded-lg bg-white p-4 ring-1 ring-slate-200 hover:ring-indigo-300">
              <div className="text-2xl font-semibold">{fmt(c.unit, c.current)}</div><div className="text-xs text-slate-500">{c.label}</div>
              {c.kind === 'series' && <div className="mt-1 text-xs text-slate-500">{c.changePct === null ? (c.previous === 0 ? 'no prior data' : '') : `${c.changePct > 0 ? '▲' : c.changePct < 0 ? '▼' : '•'} ${Math.abs(c.changePct)}% vs previous 30 days`}</div>}
            </Link>))}</div></section>))}
    </div>
  );
}
