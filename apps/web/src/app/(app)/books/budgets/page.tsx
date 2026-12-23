'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn, errMsg, inr, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Budgets() {
  const isAdmin = useMe().permissions.includes('books.admin');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const { data, error, reload } = useList<any>(() => api(`/books/reports/budget?month=${month}`), [month]);
  const [vals, setVals] = useState<Record<string, string>>({}); const [msg, setMsg] = useState('');
  async function save() {
    setMsg('');
    const lines = data.rows.map((r: any) => ({ accountId: r.accountId, amountPaise: vals[r.accountId] === undefined ? r.budgetPaise : Math.round(Number(vals[r.accountId] || 0) * 100) })).filter((l: any) => l.amountPaise > 0);
    try { await api('/books/budgets', { method: 'PUT', body: JSON.stringify({ month, lines }) }); setVals({}); setMsg('Budget saved.'); reload(); } catch (e) { setMsg(errMsg(e)); }
  }
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Budgets</h1>
      <label className="block text-sm">Month<input type="month" value={month} onChange={(e) => { setMonth(e.target.value); setVals({}); }} className={inputCls + ' max-w-[12rem]'} /></label>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {data && <div className="overflow-x-auto rounded-lg bg-white p-4 ring-1 ring-slate-200"><table className="w-full text-sm"><thead><tr className="text-left text-slate-500"><th>Account</th><th className="text-right">Budget (₹)</th><th className="text-right">Actual</th><th className="text-right">Variance</th><th className="text-right">Used</th></tr></thead>
        <tbody>{data.rows.map((r: any) => <tr key={r.accountId} className="border-t"><td className="py-1">{r.code} {r.name}</td>
          <td className="text-right">{isAdmin ? <input aria-label={`Budget ${r.name}`} type="number" min={0} className={inputCls + ' w-32 text-right'} value={vals[r.accountId] ?? (r.budgetPaise ? r.budgetPaise / 100 : '')} onChange={(e) => setVals({ ...vals, [r.accountId]: e.target.value })} /> : inr(r.budgetPaise)}</td>
          <td className="text-right">{inr(r.actualPaise)}</td><td className={`text-right ${r.budgetPaise && r.variancePaise < 0 ? 'text-red-600' : ''}`}>{r.budgetPaise ? inr(r.variancePaise) : '—'}</td><td className="text-right">{r.usedPct === null ? '—' : `${r.usedPct}%`}</td></tr>)}</tbody></table>
        {isAdmin && <button className={btn + ' mt-3'} onClick={save}>Save budget</button>}{msg && <p role="status" className="mt-2 text-sm">{msg}</p>}</div>}
    </div>
  );
}
