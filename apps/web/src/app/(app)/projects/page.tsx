'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, FormModal, inputCls, useList } from '@/components/ui';
import { hm } from '@/lib/proj';
import { useMe } from '@/lib/me';

export default function Projects() {
  const canCreate = useMe().permissions.includes('projects.write');
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1); const [creating, setCreating] = useState(false);
  const { data, error, reload } = useList(() => api(`/projects?page=${page}&pageSize=15&q=${encodeURIComponent(q)}${status ? `&status=${status}` : ''}`), [q, status, page]);
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Projects</h1>{canCreate && <button className={btn} onClick={() => setCreating(true)}>New project</button>}</div>
      <div className="flex flex-wrap gap-2"><input aria-label="Search" placeholder="Search name, code, client" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
        <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={inputCls + ' max-w-[11rem]'}><option value="">All statuses</option>{['ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}</select></div>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage}
        columns={[{ header: 'Code', cell: (p: any) => p.code }, { header: 'Name', cell: (p: any) => <Link className="text-accent-text" href={`/projects/${p.id}`}>{p.name}</Link> }, { header: 'Client', cell: (p: any) => p.clientName ?? '—' }, { header: 'Status', cell: (p: any) => p.status },
          { header: 'Team', cell: (p: any) => p._count.members }, { header: 'Tasks', cell: (p: any) => p._count.tasks }, { header: 'Logged', cell: (p: any) => `${hm(p.loggedMinutes)}${p.budgetMinutes ? ` / ${hm(p.budgetMinutes)}` : ''}` }]} />
      {creating && <FormModal title="New project" onClose={() => setCreating(false)} initial={{ billable: 'true' }}
        onSubmit={async (v) => { const p = await post('/projects', { name: v.name, description: v.description, clientName: v.clientName, clientEmail: v.clientEmail, billable: v.billable === 'true', defaultRatePaise: v.rate ? Math.round(Number(v.rate) * 100) : undefined, budgetMinutes: v.budgetHours ? Math.round(Number(v.budgetHours) * 60) : undefined, startDate: v.startDate, endDate: v.endDate }); reload(); location.assign(`/projects/${p.id}`); }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'clientName', label: 'Client name (needed for billing)' }, { name: 'clientEmail', label: 'Client email', type: 'email' }, { name: 'billable', label: 'Billing', type: 'select', required: true, options: [{ value: 'true', label: 'Billable' }, { value: 'false', label: 'Non-billable (internal)' }] },
          { name: 'rate', label: 'Default hourly rate (₹)', type: 'number' }, { name: 'budgetHours', label: 'Budget (hours)', type: 'number' }, { name: 'startDate', label: 'Start date', type: 'date' }, { name: 'endDate', label: 'End date', type: 'date' }, { name: 'description', label: 'Description', type: 'textarea' }]} />}
    </div>
  );
}
