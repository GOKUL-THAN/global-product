'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, useList } from '@/components/ui';
import { GST_STATES } from '@/lib/gst-states';
import { useMe } from '@/lib/me';

export default function Territories() {
  const admin = useMe().permissions.includes('crm.admin');
  const s = useList(() => api('/crm/settings'), []); const [adding, setAdding] = useState(false); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); s.reload(); } catch (e) { setErr(errMsg(e)); } };
  const name = (c: string) => GST_STATES.find(([x]) => x === c)?.[1] ?? c;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Access and territories</h1>
      {(err || s.error) && <p role="alert" className="text-sm text-red-600">{err || s.error}</p>}
      {s.data && <label className="flex items-center gap-2 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200"><input type="checkbox" disabled={!admin} checked={s.data.privateRecords} onChange={(e) => run(() => api('/crm/settings', { method: 'PUT', body: JSON.stringify({ privateRecords: e.target.checked }) }))} />
        People see only the leads, contacts, accounts, deals and activities they own (CRM administrators see all)</label>}
      <div className="flex items-center justify-between"><h2 className="font-medium">Territories</h2>{admin && <button className={btn} onClick={() => setAdding(true)}>New territory</button>}</div>
      <p className="text-sm text-slate-600">A new lead with no owner named goes to the owner of the territory that covers its state.</p>
      <DataTable rows={s.data?.territories ?? null} loading empty="No territories yet" columns={[
        { header: 'Name', cell: (t: any) => t.name }, { header: 'States', cell: (t: any) => t.stateCodes.map(name).join(', ') }, { header: 'Owner', cell: (t: any) => s.data.members.find((m: any) => m.id === t.ownerId)?.name ?? '—' },
        { header: '', cell: (t: any) => admin && <button className="text-red-600" onClick={() => run(() => api(`/crm/territories/${t.id}`, { method: 'DELETE' }))}>Delete</button> }]} />
      {adding && <FormModal title="New territory" submitLabel="Create" onClose={() => setAdding(false)}
        onSubmit={async (v) => { await post('/crm/territories', { name: v.name, ownerId: v.ownerId, stateCodes: v.states.split(',').map((x) => x.trim()).filter(Boolean) }); s.reload(); }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'states', label: 'GST state codes, comma separated (e.g. 29, 33)', required: true }, { name: 'ownerId', label: 'Owner', type: 'select', required: true, options: (s.data?.members ?? []).map((m: any) => ({ value: m.id, label: m.name })) }]} />}
    </div>
  );
}
