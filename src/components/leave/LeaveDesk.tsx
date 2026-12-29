'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarOff, Loader2 } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import { formatDate, todayIST } from '@/lib/dates';
import type { LeaveRequest } from '@/lib/leave';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface Data { requests: LeaveRequest[]; canRequest: boolean; canReview: boolean; students: { id: string; name: string }[] }

const BADGE = { PENDING: 'bg-amber-100 text-amber-800', APPROVED: 'bg-emerald-100 text-emerald-800', REJECTED: 'bg-red-100 text-red-700', CANCELLED: 'bg-slate-100 text-slate-600' };
const day = (value: string) => formatDate(`${value}T12:00:00+05:30`, { day: 'numeric', month: 'short', year: 'numeric' });
const EMPTY = { studentUserId: '', from: '', to: '', reason: '' };

/** One screen for asking for leave and for deciding it; the server says which the person may do. */
export default function LeaveDesk({ subtitle }: { subtitle: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<Data>('/api/leave');
    if (res.ok) {
      setData(res.data);
      if (res.data.students.length === 1) setForm((f) => ({ ...f, studentUserId: res.data.students[0].id }));
    } else {
      setData({ requests: [], canRequest: false, canReview: false, students: [] });
      setNotice({ type: 'error', message: res.error });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (method: 'POST' | 'PATCH', body: unknown, done: string) => {
    setBusy(true);
    setNotice(null);
    const res = await apiRequest('/api/leave', method, body);
    setNotice(res.ok ? { type: 'success', message: done } : { type: 'error', message: res.error });
    if (res.ok) {
      setForm(EMPTY);
      await load();
    }
    setBusy(false);
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Leave Requests</h1>
        <p className="mt-1 text-sm text-gray-500">{subtitle}</p>
      </div>

      <Notice notice={notice} />

      {data?.canRequest && data.students.length > 0 && (
        <form onSubmit={(e) => { e.preventDefault(); run('POST', form, 'Request sent.'); }} className="card grid gap-3 p-4 sm:grid-cols-3">
          {data.students.length > 1 && (
            <label className="block text-sm font-medium text-gray-700 sm:col-span-3">Child
              <select required value={form.studentUserId} onChange={(e) => setForm({ ...form, studentUserId: e.target.value })} className="input-field mt-1">
                <option value="">Choose</option>
                {data.students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          <label className="block text-sm font-medium text-gray-700">From
            <input type="date" required min={todayIST()} value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value, to: form.to || e.target.value })} className="input-field mt-1" />
          </label>
          <label className="block text-sm font-medium text-gray-700">To
            <input type="date" required min={form.from || todayIST()} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} className="input-field mt-1" />
          </label>
          <label className="block text-sm font-medium text-gray-700 sm:col-span-3">Reason
            <textarea required minLength={3} maxLength={500} rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="input-field mt-1" />
          </label>
          <button type="submit" disabled={busy} className="btn-primary px-4 py-2 text-sm sm:col-span-3 sm:justify-self-start">Send request</button>
        </form>
      )}

      {!data ? (
        <div className="card p-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-600" /></div>
      ) : data.requests.length === 0 ? (
        <div className="card p-10 text-center text-gray-500"><CalendarOff className="mx-auto mb-3 h-10 w-10 text-brand-600" />No leave requests.</div>
      ) : (
        <div className="space-y-3">
          {data.requests.map((r) => (
            <div key={r.id} className="card space-y-1 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-gray-900">{r.studentName} · {day(r.from)}{r.to !== r.from && ` to ${day(r.to)}`}</p>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${BADGE[r.status]}`}>{r.status}</span>
              </div>
              <p className="text-gray-700">{r.reason}</p>
              <p className="text-xs text-gray-500">Asked by {r.requestedByName}{r.reviewedByName && ` · decided by ${r.reviewedByName}`}{r.note && ` · ${r.note}`}</p>
              {r.status === 'PENDING' && (
                <div className="flex gap-4 pt-1">
                  {data.canReview && (
                    <>
                      <button type="button" disabled={busy} onClick={() => run('PATCH', { id: r.id, status: 'APPROVED' }, 'Approved.')} className="text-xs font-bold text-emerald-700 hover:underline">Approve</button>
                      <button type="button" disabled={busy} onClick={() => { const note = window.prompt('Reason for rejecting (optional)'); if (note !== null) run('PATCH', { id: r.id, status: 'REJECTED', note }, 'Rejected.'); }} className="text-xs font-bold text-red-600 hover:underline">Reject</button>
                    </>
                  )}
                  {data.canRequest && <button type="button" disabled={busy} onClick={() => run('PATCH', { id: r.id, status: 'CANCELLED' }, 'Cancelled.')} className="text-xs font-bold text-gray-500 hover:underline">Cancel request</button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
