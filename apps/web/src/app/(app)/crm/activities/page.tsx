'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Activities() {
  const canWrite = useMe().permissions.includes('crm.write');
  const [state, setState] = useState('open'); const [creating, setCreating] = useState(false); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api(`/crm/activities?state=${state}`), [state]);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Activities & tasks</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New activity</button>}</div>
      <select aria-label="State" value={state} onChange={(e) => setState(e.target.value)} className="rounded-md border px-2 py-1.5 text-sm"><option value="open">Open</option><option value="overdue">Overdue</option><option value="done">Done</option></select>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <DataTable rows={data ?? null} error={error} empty="Nothing here"
        columns={[{ header: 'Type', cell: (r: any) => r.type }, { header: 'Subject', cell: (r: any) => r.subject }, { header: 'Due', cell: (r: any) => (r.dueAt ? new Date(r.dueAt).toLocaleString() : '—') },
          { header: 'Related', cell: (r: any) => r.entity ?? '—' },
          { header: '', cell: (r: any) => canWrite && !r.completedAt && <button className="text-indigo-600" onClick={async () => { try { await post(`/crm/activities/${r.id}/complete`); reload(); } catch (e) { setMsg(errMsg(e)); } }}>Mark done</button> }]} />
      {creating && <FormModal title="New activity" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/crm/activities', { ...v, dueAt: v.dueAt ? new Date(v.dueAt).toISOString() : undefined }); reload(); }}
        fields={[{ name: 'type', label: 'Type', type: 'select', required: true, options: ['TASK', 'CALL', 'MEETING', 'NOTE'].map((t) => ({ value: t, label: t })) }, { name: 'subject', label: 'Subject', required: true }, { name: 'dueAt', label: 'Due', type: 'date' }, { name: 'notes', label: 'Notes', type: 'textarea' }]} />}
    </div>
  );
}
