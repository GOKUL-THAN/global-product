'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/clientApi';

interface Row { id: string; label: string }
interface Data { holidays: Row[]; slots: Row[]; members: Row[]; branches: { id: string; name: string }[] }

const EMPTY = { title: '', date: '', branchId: '' };

function Removable({ title, rows, verb, onRemove }: { title: string; rows: Row[]; verb: string; onRemove: (row: Row) => void }) {
  return (
    <details className="card p-4">
      <summary className="cursor-pointer text-sm font-bold text-slate-900">{title} ({rows.length})</summary>
      <ul className="mt-2 max-h-64 divide-y divide-slate-100 overflow-auto text-sm">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-3 py-1.5">
            <span>{row.label}</span>
            <button type="button" onClick={() => window.confirm(`${verb} "${row.label}"?`) && onRemove(row)} className="text-xs font-bold text-red-600 hover:underline">{verb}</button>
          </li>
        ))}
        {!rows.length && <li className="py-2 text-slate-400">None</li>}
      </ul>
    </details>
  );
}

export default function ScheduleManager() {
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await apiRequest<Data>('/api/admin/schedule');
    if (res.ok) setData(res.data);
    else setError(res.error);
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (body: Record<string, string>) => {
    setError('');
    const res = await apiRequest('/api/admin/schedule', 'POST', body);
    if (!res.ok) return setError(res.error);
    setForm(EMPTY);
    // The calendar below is rendered on the server.
    window.location.reload();
  };

  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); run({ action: 'ADD_HOLIDAY', ...form }); }} className="card flex flex-wrap items-end gap-2 p-4">
        <label className="min-w-[200px] flex-1 text-sm font-semibold text-slate-700">Add a holiday
          <input required minLength={2} maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Pongal" className="input-field mt-1 w-full" />
        </label>
        <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} aria-label="Date" className="input-field" />
        <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} aria-label="Branch" className="input-field">
          <option value="">All branches</option>
          {data?.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <button className="btn-primary px-4 py-2 text-sm">Add</button>
      </form>
      {data && (
        <>
          <Removable title="Holidays" rows={data.holidays} verb="Delete" onRemove={(r) => run({ action: 'DELETE_HOLIDAY', id: r.id })} />
          <Removable title="Weekly timetable slots" rows={data.slots} verb="Delete" onRemove={(r) => run({ action: 'DELETE_SLOT', id: r.id })} />
          <Removable title="Students in batches" rows={data.members} verb="Remove" onRemove={(r) => run({ action: 'REMOVE_STUDENT', id: r.id })} />
        </>
      )}
    </div>
  );
}
