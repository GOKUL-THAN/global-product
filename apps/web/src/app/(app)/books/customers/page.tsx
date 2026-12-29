'use client';
import { OpenCustomer } from '@/components/open-customer';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, inputCls, useList, ErrorNote } from '@/components/ui';
import { useMe } from '@/lib/me';

const KIND = 'CUSTOMER';
export default function Parties() {
  const canWrite = useMe().permissions.includes('books.write');
  const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [creating, setCreating] = useState(false); const [msg, setMsg] = useState(''); const [editing, setEditing] = useState<any>(null);
  const { data, error, reload } = useList(() => api(`/books/parties?kind=${KIND}&page=${page}&pageSize=15&q=${encodeURIComponent(q)}`), [q, page]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Customers</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New customer</button>}</div>
      <input aria-label="Search" placeholder="Search name, email, GSTIN" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
      <ErrorNote>{msg}</ErrorNote>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage}
        columns={[{ header: 'Name', cell: (r: any) => <span>{r.name}<OpenCustomer type="BOOKS_PARTY" id={r.id} /></span> }, { header: 'GSTIN', cell: (r: any) => r.gstin ?? '—' }, { header: 'State', cell: (r: any) => r.stateCode ?? '—' }, { header: 'Email', cell: (r: any) => r.email ?? '—' }, { header: 'Phone', cell: (r: any) => r.phone ?? '—' },
          { header: '', cell: (r: any) => canWrite && <span className="space-x-3"><button className="text-accent-text" onClick={() => setEditing(r)}>Edit</button><button className="text-danger" onClick={async () => { if (!confirm(`Delete ${r.name}?`)) return; try { await api(`/books/parties/${r.id}`, { method: 'DELETE' }); reload(); } catch (e) { setMsg(errMsg(e)); } }}>Delete</button></span> }]} />
      {editing && <FormModal title={`Edit customer`} onClose={() => setEditing(null)}
        initial={{ name: editing.name, gstin: editing.gstin ?? '', stateCode: editing.stateCode ?? '', email: editing.email ?? '', phone: editing.phone ?? '', address: editing.address ?? '' }}
        onSubmit={async (v) => { await api(`/books/parties/${editing.id}`, { method: 'PATCH', body: JSON.stringify({ name: v.name, gstin: v.gstin ?? null, stateCode: v.stateCode ?? (v.gstin ? undefined : null), email: v.email ?? null, phone: v.phone ?? null, address: v.address ?? null }) }); reload(); }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'gstin', label: 'GSTIN' }, { name: 'stateCode', label: 'State code (2 digits, from GSTIN if blank)' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' }, { name: 'address', label: 'Address' }]} />}
      {creating && <FormModal title="New customer" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/books/parties', { kind: KIND, ...v }); reload(); }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'gstin', label: 'GSTIN' }, { name: 'stateCode', label: 'State code (2 digits, from GSTIN if blank)' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' }, { name: 'address', label: 'Address' }]} />}
    </div>
  );
}
