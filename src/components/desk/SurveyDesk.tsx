'use client';

import { useState } from 'react';
import { formatDate, todayIST } from '@/lib/dates';
import type { Survey } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

type Row = Survey & { open: boolean; mine: string | null; results: { option: string; names: string[] }[] | null };
interface Data { surveys: Row[]; canManage: boolean }

const EMPTY = { title: '', description: '', audience: 'PARENT', options: 'I agree\nI do not agree', closesOn: '' };

export default function SurveyDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/surveys');
  const [form, setForm] = useState(EMPTY);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const options = form.options.split('\n').map((o) => o.trim()).filter(Boolean);
    if (await send({ action: 'CREATE', ...form, options }, 'Sent.')) setForm(EMPTY);
  };

  return (
    <Frame title="Surveys &amp; Consent Forms" subtitle={data?.canManage ? 'Ask students, parents or teachers, and see who answered.' : 'Questions and consent forms that need your answer.'} notice={notice} loading={!data}>
      {data?.canManage && (
        <form onSubmit={create} className="card grid gap-3 p-4 sm:grid-cols-2">
          <input required minLength={3} maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title, e.g. Study tour consent" aria-label="Title" className="input-field sm:col-span-2" />
          <textarea rows={3} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Details" aria-label="Details" className="input-field sm:col-span-2" />
          <label className="text-sm text-gray-700">Who answers
            <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} className="input-field mt-1"><option value="PARENT">Parents</option><option value="STUDENT">Students</option><option value="TEACHER">Teachers</option></select>
          </label>
          <label className="text-sm text-gray-700">Closes on<input type="date" required min={todayIST()} value={form.closesOn} onChange={(e) => setForm({ ...form, closesOn: e.target.value })} className="input-field mt-1" /></label>
          <label className="text-sm text-gray-700 sm:col-span-2">Choices, one per line<textarea required rows={3} value={form.options} onChange={(e) => setForm({ ...form, options: e.target.value })} className="input-field mt-1" /></label>
          <button disabled={busy} className="btn-primary px-4 py-2 text-sm sm:justify-self-start">Send</button>
        </form>
      )}

      {!data?.surveys.length ? <Empty>Nothing to answer.</Empty> : data.surveys.map((s) => (
        <div key={s.id} className="card space-y-2 p-4 text-sm">
          <p className="font-bold text-gray-900">{s.title}</p>
          <p className="text-xs text-gray-500">{s.open ? 'Open until' : 'Closed on'} {formatDate(`${s.closesOn}T12:00:00+05:30`)}{data.canManage && ` · ${s.audience.toLowerCase()}s`}</p>
          {s.description && <p className="whitespace-pre-line text-gray-700">{s.description}</p>}
          {s.results ? (
            <>
              {s.results.map((r) => (
                <details key={r.option}><summary className="cursor-pointer text-gray-800">{r.option}: <b>{r.names.length}</b></summary><p className="pl-4 text-xs text-gray-500">{r.names.join(', ') || 'Nobody yet'}</p></details>
              ))}
              <button type="button" onClick={() => window.confirm('Delete this and all its answers?') && send({ action: 'DELETE', id: s.id }, 'Deleted.')} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              {s.options.map((o) => (
                <button key={o} type="button" disabled={busy || !s.open} aria-pressed={s.mine === o} onClick={() => send({ action: 'ANSWER', id: s.id, option: o }, 'Your answer was saved.')} className={`rounded-full border px-4 py-1.5 text-xs font-bold disabled:opacity-60 ${s.mine === o ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-300 text-gray-700'}`}>{o}</button>
              ))}
            </div>
          )}
        </div>
      ))}
    </Frame>
  );
}
