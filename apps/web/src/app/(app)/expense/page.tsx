'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, inr, useList } from '@/components/ui';
import { StatusBadge } from '@/components/breakdown';
import { useMe } from '@/lib/me';

export default function Claims() {
  const me = useMe(); const admin = me.permissions.includes('expense.admin'); const canWrite = me.permissions.includes('expense.write');
  const [scope, setScope] = useState('mine'); const [page, setPage] = useState(1); const [creating, setCreating] = useState(false);
  const list = useList(() => api(`/expense/claims?scope=${scope}&page=${page}`), [scope, page, creating]);
  const projects = useList(() => api('/expense/projects'), []);
  const tabs = [['mine', 'My claims'], ['approvals', 'To approve'], ...(admin ? [['all', 'All claims']] : [])];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Expense claims</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New claim</button>}</div>
      <div className="flex flex-wrap gap-2">{tabs.map(([k, label]) => <button key={k} aria-pressed={scope === k} className={scope === k ? btn : btn2} onClick={() => { setScope(k); setPage(1); }}>{label}</button>)}</div>
      <DataTable rows={list.data?.items ?? null} error={list.error} loading total={list.data?.total} page={page} pageSize={list.data?.pageSize} onPage={setPage} empty="No claims here"
        columns={[{ header: 'Claim', cell: (c: any) => <Link className="text-accent-text" href={`/expense/claims/${c.id}`}>{c.code}</Link> }, { header: 'Title', cell: (c: any) => c.title }, { header: 'Claimant', cell: (c: any) => c.claimant }, { header: 'Status', cell: (c: any) => <StatusBadge status={c.status} /> }, { header: 'Total', cell: (c: any) => inr(c.totalPaise) }]} />
      {creating && <FormModal title="New claim" submitLabel="Create" onClose={() => setCreating(false)}
        onSubmit={async (v) => { const c = await post('/expense/claims', v); location.assign(`/expense/claims/${c.id}`); }}
        fields={[{ name: 'title', label: 'Title', required: true }, { name: 'projectId', label: 'Project', type: 'select', options: (projects.data ?? []).map((p: any) => ({ value: p.id, label: `${p.code} ${p.name}` })) }]} />}
    </div>
  );
}
