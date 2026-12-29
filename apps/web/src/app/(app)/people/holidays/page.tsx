'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Holidays() {
  const canEdit = useMe().permissions.includes('people.write'); const [year, setYear] = useState(new Date().getFullYear()); const [adding, setAdding] = useState(false); const [err, setErr] = useState('');
  const { data, error, reload } = useList(() => api(`/people/holidays?year=${year}`), [year]);
  return (
    <div className="space-y-4"><div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Holidays</h1>{canEdit && <button className={btn} onClick={() => setAdding(true)}>Add holiday</button>}</div>
      <div className="flex items-center gap-2 text-sm"><button className="text-indigo-600" onClick={() => setYear(year - 1)}>← {year - 1}</button><b>{year}</b><button className="text-indigo-600" onClick={() => setYear(year + 1)}>{year + 1} →</button></div>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <DataTable rows={data ?? null} error={error} empty="No holidays set for this year" columns={[{ header: 'Date', cell: (h: any) => h.date.slice(0, 10) }, { header: 'Holiday', cell: (h: any) => h.name }, { header: 'Applies to', cell: (h: any) => h.location || 'Everyone' }, { header: '', cell: (h: any) => canEdit && <button className="text-red-600" onClick={async () => { setErr(''); try { await api(`/people/holidays/${h.id}`, { method: 'DELETE' }); reload(); } catch (e) { setErr(errMsg(e)); } }}>Remove</button> }]} />
      <p className="text-xs text-slate-500">Weekends are Saturday and Sunday. Holidays and weekends are not counted as leave days or payable working days.</p>
      {adding && <FormModal title="Add holiday" onClose={() => setAdding(false)} onSubmit={async (v) => { await post('/people/holidays', v); reload(); }} fields={[{ name: 'date', label: 'Date', type: 'date', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'location', label: 'Work location (blank = everyone)' }]} />}
    </div>
  );
}
