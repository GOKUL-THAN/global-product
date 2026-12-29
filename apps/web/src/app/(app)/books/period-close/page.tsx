'use client';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { btn, errMsg, inputCls, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function PeriodClose() {
  const me = useMe(); const admin = me.permissions.includes('books.admin');
  const { data, error, reload } = useList<any>(() => api('/books/period-lock'), []);
  const [date, setDate] = useState(''); const [reason, setReason] = useState(''); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true);
    try { const r = await api('/books/period-lock', { method: 'PUT', body: JSON.stringify({ lockedThrough: date, reason: reason || undefined }) }); setMsg(`Books locked through ${r.lockedThrough}.${r.warnings.length ? ' Warning: ' + r.warnings.join('; ') : ''}`); setReason(''); reload(); }
    catch (e2) { setErr(e2 instanceof ApiError ? e2.message : errMsg(e2)); } finally { setBusy(false); }
  }
  const [yearEnd, setYearEnd] = useState('');
  async function close(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    if (!confirm(`Post the year-end closing entry dated ${yearEnd}? A posted entry cannot be edited or reversed.`)) return;
    setBusy(true);
    try { const r = await api('/books/year-close', { method: 'POST', body: JSON.stringify({ yearEnd }) }); setMsg(`Closed as ${r.number}; profit moved to retained earnings: ${inr(r.profitPaise)}`); }
    catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  }
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="max-w-xl space-y-4"><h1 className="text-2xl font-semibold">Period close</h1>
      <p className="text-sm text-slate-600">Locking a date stops any entry dated on or before it from being posted (invoices, bills, payments, journals), in the application and in the database. Corrections to a closed period must be made in an open period, or the lock must be reopened with a recorded reason.</p>
      <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><div className="text-xs text-slate-500">Books are locked through</div><div data-testid="lock-state" className="text-2xl font-semibold">{data.lockedThrough ?? 'Not locked'}</div></div>
      {err && <p role="alert" className="text-red-600">{err}</p>}{msg && <p role="status" className="text-green-700">{msg}</p>}
      {admin ? <form onSubmit={save} className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <label className="block text-sm">Lock through<input aria-label="Lock through" type="date" required className={`${inputCls} block`} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="block text-sm">Reason (required to move the lock earlier)<input aria-label="Reason" className={`${inputCls} block w-full`} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <button className={btn} disabled={busy}>Set lock</button></form> : <p className="text-sm text-slate-500">Only Books administrators can change the lock.</p>}
      {admin && <form onSubmit={close} className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <h2 className="font-medium">Year-end close</h2>
        <p className="text-sm text-slate-600">Moves income and expense balances up to this date into retained earnings. Do this before locking the date. The entry cannot be reversed.</p>
        <label className="block text-sm">Financial year ends<input aria-label="Financial year ends" type="date" required className={`${inputCls} block`} value={yearEnd} onChange={(e) => setYearEnd(e.target.value)} /></label>
        <button className={btn} disabled={busy}>Close year</button></form>}
    </div>
  );
}
