'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Warehouses() {
  const canAdmin = useMe().permissions.includes('inventory.admin');
  const { data, error, reload } = useList(() => api('/inventory/warehouses'), []); const [creating, setCreating] = useState(false); const [msg, setMsg] = useState('');
  return (
    <div className="space-y-4"><div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Warehouses</h1>{canAdmin && <button className={btn} onClick={() => setCreating(true)}>New warehouse</button>}</div>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <DataTable rows={data ?? null} error={error} columns={[{ header: 'Code', cell: (w: any) => w.code }, { header: 'Name', cell: (w: any) => w.name }, { header: 'Address', cell: (w: any) => w.address ?? '—' }, { header: 'Status', cell: (w: any) => (w.isActive ? 'Active' : 'Inactive') },
        { header: 'Auto reorder', cell: (w: any) => <input type="checkbox" aria-label={`Auto reorder into ${w.code}`} disabled={!canAdmin || !w.isActive} checked={!!w.autoReorderById} onChange={async (e) => { setMsg(''); try { await api(`/inventory/warehouses/${w.id}`, { method: 'PATCH', body: JSON.stringify({ autoReorder: e.target.checked }) }); reload(); } catch (x) { setMsg(errMsg(x)); } }} /> },
        { header: '', cell: (w: any) => canAdmin && <button className="text-indigo-600" onClick={async () => { setMsg(''); try { await api(`/inventory/warehouses/${w.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !w.isActive }) }); reload(); } catch (e) { setMsg(errMsg(e)); } }}>{w.isActive ? 'Deactivate' : 'Activate'}</button> }]} />
      <p className="text-xs text-slate-500">Auto reorder raises a purchase request for low stock into one warehouse. Someone still has to approve it.</p>
      {creating && <FormModal title="New warehouse" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/inventory/warehouses', v); reload(); }} fields={[{ name: 'code', label: 'Code (e.g. MAIN)', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'address', label: 'Address' }]} />}
    </div>
  );
}
