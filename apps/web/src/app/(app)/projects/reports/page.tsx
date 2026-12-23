'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { inputCls, useList } from '@/components/ui';
import { hm } from '@/lib/proj';

export default function Reports() {
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10)); const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const { data: d, error } = useList(() => api(`/projects/reports/utilization?from=${from}&to=${to}`), [from, to]);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Utilization</h1>
      <div className="flex gap-2"><input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' max-w-[10rem]'} /><input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' max-w-[10rem]'} /></div>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {d && <div className="max-w-3xl rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200"><p className="mb-2 text-slate-500">Capacity per person: {hm(d.capacityMinutesPerPerson)} (8h × weekdays in range)</p>
        <table className="w-full"><tbody><tr className="text-left text-slate-500"><th>Person</th><th className="text-right">Billable</th><th className="text-right">Non-billable</th><th className="text-right">Utilization</th></tr>
          {d.rows.map((r: any) => <tr key={r.userId}><td className="py-1">{r.name}</td><td className="text-right">{hm(r.billableMinutes)}</td><td className="text-right">{hm(r.nonBillableMinutes)}</td><td className="text-right">{r.utilizationPct}%</td></tr>)}
          {!d.rows.length && <tr><td className="py-2 text-slate-500" colSpan={4}>No time logged in this period.</td></tr>}</tbody></table></div>}
    </div>
  );
}
