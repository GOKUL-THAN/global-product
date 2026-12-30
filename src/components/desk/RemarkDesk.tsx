'use client';

import { useState } from 'react';
import { formatDate } from '@/lib/dates';
import type { Remark } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

interface Data { remarks: (Remark & { canDelete: boolean })[]; students: { id: string; name: string }[]; canWrite: boolean }

const KINDS = { PRAISE: ['Well done', 'bg-emerald-100 text-emerald-800'], CONCERN: ['Needs attention', 'bg-amber-100 text-amber-900'], NOTE: ['Note', 'bg-slate-100 text-slate-700'] } as const;

export default function RemarkDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/remarks');
  const [form, setForm] = useState({ studentId: '', kind: 'PRAISE', text: '' });

  return (
    <Frame title="Teacher Remarks" subtitle={data?.canWrite ? 'Praise, concerns and notes. The student and their parents can read them.' : 'What teachers have written.'} notice={notice} loading={!data}>
      {data?.canWrite && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await send(form, 'Remark sent.')) setForm({ ...form, text: '' }); }} className="card grid gap-3 p-4 sm:grid-cols-2">
          <select required value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} aria-label="Student" className="input-field">
            <option value="">Choose a student</option>
            {data.students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} aria-label="Type" className="input-field">
            {Object.entries(KINDS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <textarea required minLength={3} maxLength={500} rows={2} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} placeholder="Remark" aria-label="Remark" className="input-field sm:col-span-2" />
          <button disabled={busy} className="btn-primary px-4 py-2 text-sm sm:justify-self-start">Send</button>
        </form>
      )}
      {!data?.remarks.length ? <Empty>No remarks yet.</Empty> : data.remarks.map((r) => (
        <div key={r.id} className="card p-4 text-sm">
          <p className="text-xs text-gray-500"><span className={`mr-2 rounded-full px-2 py-0.5 font-bold ${KINDS[r.kind][1]}`}>{KINDS[r.kind][0]}</span>{r.studentName} · {r.byName} · {formatDate(r.at)}</p>
          <p className="mt-1 whitespace-pre-line text-gray-800">{r.text}</p>
          {r.canDelete && <button type="button" onClick={() => window.confirm('Delete this remark?') && send({ id: r.id, studentId: r.studentId }, 'Deleted.', 'DELETE')} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>}
        </div>
      ))}
    </Frame>
  );
}
