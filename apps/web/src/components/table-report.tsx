'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { card, errMsg, ErrorNote, inputCls } from '@/components/ui';
import { formatNumber } from '@/lib/format';

/** Count, and optionally the total of a number field, for each value of one field. */
export function TableReport({ table }: { table: { id: string; fields: any[] } }) {
  const [by, setBy] = useState(''); const [sum, setSum] = useState(''); const [res, setRes] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { setBy(''); setSum(''); }, [table.id]);
  useEffect(() => {
    setRes(null); setErr('');
    if (!by) return;
    let live = true;
    api(`/creator/tables/${table.id}/report?${new URLSearchParams({ groupBy: by, ...(sum && { sum }) })}`).then((r) => live && setRes(r)).catch((e) => live && setErr(errMsg(e)));
    return () => { live = false; };
  }, [table.id, by, sum]);
  const groupable = table.fields.filter((f) => ['text', 'select', 'checkbox', 'date', 'email'].includes(f.type));
  const numbers = table.fields.filter((f) => ['number', 'formula'].includes(f.type));
  if (!groupable.length) return null;
  return (
    <details className={`${card} p-3 text-sm`}><summary className="cursor-pointer font-medium">Report</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <select aria-label="Group records by" className={inputCls + ' max-w-48'} value={by} onChange={(e) => setBy(e.target.value)}><option value="">Group by…</option>{groupable.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
        {numbers.length > 0 && <select aria-label="Total field" className={inputCls + ' max-w-48'} value={sum} onChange={(e) => setSum(e.target.value)}><option value="">Count only</option>{numbers.map((f) => <option key={f.key} value={f.key}>Total {f.label}</option>)}</select>}
      </div>
      <ErrorNote>{err}</ErrorNote>
      {res && <div className="overflow-x-auto"><table className="mt-2"><thead><tr className="text-left text-faint"><th className="pr-6">{res.groupBy}</th><th className="pr-6">Records</th>{res.sum && <th>Total {res.sum}</th>}</tr></thead>
        <tbody>{res.rows.map((r: any) => <tr key={r.label}><td className="pr-6">{r.label}</td><td className="pr-6">{r.count}</td>{res.sum && <td>{formatNumber(r.total)}</td>}</tr>)}</tbody></table></div>}
    </details>
  );
}
