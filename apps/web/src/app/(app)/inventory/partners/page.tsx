'use client';
import { OpenCustomer } from '@/components/open-customer';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, FormModal, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Partners() {
  const canWrite = useMe().permissions.includes('inventory.write');
  const [kind, setKind] = useState('SUPPLIER'); const [page, setPage] = useState(1); const [creating, setCreating] = useState(false);
  const { data, error, reload } = useList(() => api(`/inventory/partners?kind=${kind}&page=${page}&pageSize=15`), [kind, page]);
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Suppliers &amp; customers</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New partner</button>}</div>
      <select aria-label="Partner type" value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }} className={inputCls + ' max-w-[12rem]'}><option value="SUPPLIER">Suppliers</option><option value="CUSTOMER">Customers</option></select>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage}
        columns={[{ header: 'Name', cell: (p: any) => <span>{p.name}{p.kind === 'CUSTOMER' && <OpenCustomer type="INV_PARTNER" id={p.id} />}</span> }, { header: 'Email', cell: (p: any) => p.email ?? '—' }, { header: 'Phone', cell: (p: any) => p.phone ?? '—' }, { header: 'Address', cell: (p: any) => p.address ?? '—' }]} />
      {creating && <FormModal title="New partner" initial={{ kind }} onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/inventory/partners', v); reload(); }}
        fields={[{ name: 'kind', label: 'Type', type: 'select', required: true, options: [{ value: 'SUPPLIER', label: 'Supplier' }, { value: 'CUSTOMER', label: 'Customer' }] }, { name: 'name', label: 'Name', required: true }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' }, { name: 'address', label: 'Address' }]} />}
    </div>
  );
}
