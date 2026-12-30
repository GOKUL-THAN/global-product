'use client';

import { useState } from 'react';
import { formatDate, todayIST } from '@/lib/dates';
import type { DiaryEntry } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

interface Data { entries: (DiaryEntry & { canDelete: boolean })[]; groups: { id: string; name: string }[]; canWrite: boolean }

export default function DiaryDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/diary');
  const [form, setForm] = useState({ group: '', date: todayIST(), topic: '', homework: '' });
  const [filter, setFilter] = useState('');

  const names = Array.from(new Set(data?.entries.map((e) => e.groupName) ?? []));
  const shown = data?.entries.filter((e) => !filter || e.groupName === filter) ?? [];

  return (
    <Frame title="Class Diary" subtitle="What was taught in each class, and the homework set." notice={notice} loading={!data}>
      {data?.canWrite && (
        <form
          onSubmit={async (e) => { e.preventDefault(); if (await send(form, 'Added to the diary.')) setForm({ ...form, topic: '', homework: '' }); }}
          className="card grid gap-3 p-4 sm:grid-cols-2"
        >
          <select required value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })} aria-label="Class" className="input-field">
            <option value="">Choose a course or batch</option>
            {data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} aria-label="Date" className="input-field" />
          <input required minLength={2} maxLength={200} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} placeholder="Topic covered" aria-label="Topic covered" className="input-field sm:col-span-2" />
          <textarea rows={2} maxLength={1000} value={form.homework} onChange={(e) => setForm({ ...form, homework: e.target.value })} placeholder="Homework (optional)" aria-label="Homework" className="input-field sm:col-span-2" />
          <button disabled={busy} className="btn-primary px-4 py-2 text-sm sm:justify-self-start">Add entry</button>
        </form>
      )}

      {names.length > 1 && (
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Show one class" className="input-field">
          <option value="">All classes</option>
          {names.map((n) => <option key={n}>{n}</option>)}
        </select>
      )}
      {filter && <p className="text-sm text-gray-600">{shown.length} lessons logged for {filter}.</p>}

      {!shown.length ? <Empty>No diary entries yet.</Empty> : shown.map((e) => (
        <div key={e.id} className="card space-y-1 p-4 text-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-700">{formatDate(`${e.date}T12:00:00+05:30`)} · {e.groupName} · {e.teacherName}</p>
          <p className="font-bold text-gray-900">{e.topic}</p>
          {e.homework && <p className="whitespace-pre-line text-gray-700"><b>Homework:</b> {e.homework}</p>}
          {e.canDelete && <button type="button" onClick={() => window.confirm('Delete this diary entry?') && send({ id: e.id }, 'Deleted.', 'DELETE')} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>}
        </div>
      ))}
    </Frame>
  );
}
