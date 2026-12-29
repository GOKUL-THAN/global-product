'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { card, ErrorNote, inputCls, useList } from '@/components/ui';
import { hm } from '@/lib/proj';

export default function Reports() {
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10)); const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const { data: d, error } = useList(() => api(`/projects/reports/utilization?from=${from}&to=${to}`), [from, to]);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Utilization</h1>
      <div className="flex flex-wrap gap-2"><input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' max-w-[10rem]'} /><input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' max-w-[10rem]'} /></div>
      <ErrorNote>{error}</ErrorNote>
      {d && <div className={`${card} max-w-3xl p-4 text-sm`}><p className="mb-2 text-faint">Capacity per person: {hm(d.capacityMinutesPerPerson)} (8h × weekdays in range)</p>
        <div className="overflow-x-auto"><table className="w-full"><thead><tr className="text-left text-faint"><th>Person</th><th className="text-right">Billable</th><th className="text-right">Non-billable</th><th className="text-right">Utilization</th></tr></thead><tbody>
          {d.rows.map((r: any) => <tr key={r.userId}><td className="py-1">{r.name}</td><td className="text-right">{hm(r.billableMinutes)}</td><td className="text-right">{hm(r.nonBillableMinutes)}</td><td className="text-right">{r.utilizationPct}%</td></tr>)}
          {!d.rows.length && <tr><td className="py-2 text-faint" colSpan={4}>No time logged in this period.</td></tr>}</tbody></table></div></div>}
    </div>
  );
}
