'use client';
import { splitCustom, useCustomFields } from '@/lib/crm-meta';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, FormModal, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { Duplicates } from '@/components/duplicates';

export default function Contacts() {
  const canWrite = useMe().permissions.includes('crm.write');
  const cf = useCustomFields('contact'); const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [creating, setCreating] = useState(false);
  const { data, error, reload } = useList(() => api(`/crm/contacts?page=${page}&pageSize=15&q=${encodeURIComponent(q)}`), [q, page]);
  const accounts = useList(() => api('/crm/accounts?pageSize=100'), []);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Contacts</h1><div className="flex flex-wrap gap-2"><Duplicates entity="contacts" />{canWrite && <button className={btn} onClick={() => setCreating(true)}>New contact</button>}</div></div>
      <input aria-label="Search contacts" placeholder="Search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage}
        columns={[{ header: 'Name', cell: (r: any) => <Link className="text-accent-text" href={`/crm/contacts/${r.id}`}>{r.firstName} {r.lastName}</Link> }, { header: 'Email', cell: (r: any) => r.email ?? '—' }, { header: 'Phone', cell: (r: any) => r.phone ?? '—' }, { header: 'Account', cell: (r: any) => r.account?.name ?? '—' }, { header: 'Title', cell: (r: any) => r.title ?? '—' }]} />
      {creating && <FormModal title="New contact" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/crm/contacts', splitCustom(v, cf.defs)); reload(); }}
        fields={[{ name: 'firstName', label: 'First name', required: true }, { name: 'lastName', label: 'Last name', required: true }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' }, { name: 'title', label: 'Job title' },
          { name: 'accountId', label: 'Account', type: 'select', options: (accounts.data?.items ?? []).map((a: any) => ({ value: a.id, label: a.name })) }, ...cf.fields]} />}
    </div>
  );
}
