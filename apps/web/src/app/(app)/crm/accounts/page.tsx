'use client';
import { splitCustom, useCustomFields } from '@/lib/crm-meta';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, FormModal, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Accounts() {
  const canWrite = useMe().permissions.includes('crm.write');
  const cf = useCustomFields('account'); const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [creating, setCreating] = useState(false);
  const { data, error, reload } = useList(() => api(`/crm/accounts?page=${page}&pageSize=15&q=${encodeURIComponent(q)}`), [q, page]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Accounts</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New account</button>}</div>
      <input aria-label="Search accounts" placeholder="Search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage}
        columns={[{ header: 'Name', cell: (r: any) => <Link className="text-accent-text" href={`/crm/accounts/${r.id}`}>{r.name}</Link> }, { header: 'Industry', cell: (r: any) => r.industry ?? '—' }, { header: 'City', cell: (r: any) => r.city ?? '—' }, { header: 'GSTIN', cell: (r: any) => r.gstin ?? '—' }, { header: 'Phone', cell: (r: any) => r.phone ?? '—' }]} />
      {creating && <FormModal title="New account" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/crm/accounts', splitCustom(v, cf.defs)); reload(); }}
        fields={[{ name: 'name', label: 'Account name', required: true }, { name: 'industry', label: 'Industry' }, { name: 'city', label: 'City' }, { name: 'state', label: 'State' }, { name: 'phone', label: 'Phone' }, { name: 'gstin', label: 'GSTIN (15 chars)' }, ...cf.fields]} />}
    </div>
  );
}
