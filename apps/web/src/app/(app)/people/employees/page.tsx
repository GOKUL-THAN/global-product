'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inputCls, useList, ErrorNote } from '@/components/ui';
import { StatusBadge } from '@/components/breakdown';
import { useMe } from '@/lib/me';
import { ExportButton, useCustomColumns } from '@/components/custom-fields';
import { formatDay } from '@/lib/format';

export default function Employees() {
  const isAdmin = useMe().permissions.includes('people.admin');
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1); const [creating, setCreating] = useState(false); const [deps, setDeps] = useState(false); const [err, setErr] = useState('');
  const { data, error, reload } = useList(() => api(`/people/employees?page=${page}&pageSize=20&q=${encodeURIComponent(q)}${status ? `&status=${status}` : ''}`), [q, status, page]);
  const custom = useCustomColumns('employee', data?.items);
  const departments = useList(() => api('/people/departments'), [deps, creating]); const users = useList(() => api('/people/users'), [creating]); const all = useList(() => api('/people/employees?status=ACTIVE&pageSize=100'), [creating]);
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Employees</h1><span className="flex flex-wrap gap-2"><ExportButton entity="employee" /><button className={btn2} onClick={() => setDeps(true)}>Departments</button><button className={btn} onClick={() => setCreating(true)}>New employee</button></span></div>
      <div className="flex flex-wrap gap-2"><input aria-label="Search" placeholder="Search name, email, code" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
        <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={inputCls + ' max-w-[10rem]'}><option value="">All</option><option>ACTIVE</option><option>EXITED</option></select></div>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={20} onPage={setPage}
        columns={[{ header: 'Code', cell: (e: any) => e.code }, { header: 'Name', cell: (e: any) => <Link className="text-accent-text" href={`/people/employees/${e.id}`}>{e.fullName}</Link> }, { header: 'Designation', cell: (e: any) => e.designation ?? '—' }, { header: 'Department', cell: (e: any) => e.department ?? '—' }, { header: 'Reports to', cell: (e: any) => e.manager ?? '—' }, { header: 'Joined', cell: (e: any) => formatDay(e.joinDate) }, { header: 'Status', cell: (e: any) => <StatusBadge status={e.status} /> }, ...custom]} />
      {creating && <FormModal title="New employee" onClose={() => setCreating(false)} initial={{ employmentType: 'FULL_TIME' }}
        onSubmit={async (v) => { await post('/people/employees', { fullName: v.fullName, email: v.email, phone: v.phone, designation: v.designation, departmentId: v.departmentId, managerId: v.managerId, userId: v.userId, employmentType: v.employmentType, workLocation: v.workLocation, joinDate: v.joinDate, monthlyGrossPaise: isAdmin && v.salary ? Math.round(Number(v.salary) * 100) : undefined }); reload(); }}
        fields={[{ name: 'fullName', label: 'Full name', required: true }, { name: 'email', label: 'Work email', type: 'email', required: true }, { name: 'userId', label: 'Linked login (so they can use self-service)', type: 'select', options: (users.data ?? []).map((x: any) => ({ value: x.id, label: `${x.fullName} (${x.email})` })) }, { name: 'phone', label: 'Phone' }, { name: 'joinDate', label: 'Joining date', type: 'date', required: true }, { name: 'designation', label: 'Designation' },
          { name: 'departmentId', label: 'Department', type: 'select', options: (departments.data ?? []).map((d: any) => ({ value: d.id, label: d.name })) }, { name: 'managerId', label: 'Reports to', type: 'select', options: (all.data?.items ?? []).map((e: any) => ({ value: e.id, label: e.fullName })) },
          { name: 'employmentType', label: 'Employment type', type: 'select', options: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'].map((x) => ({ value: x, label: x.replace('_', ' ') })) }, { name: 'workLocation', label: 'Work location' }, ...(isAdmin ? [{ name: 'salary', label: 'Monthly gross salary (₹)', type: 'number' as const }] : [])]} />}
      {deps && <FormModal title="Add department" onClose={() => setDeps(false)} submitLabel="Add" onSubmit={async (v) => { setErr(''); await post('/people/departments', { name: v.name }); }} fields={[{ name: 'name', label: 'Department name', required: true }]} />}
      <ErrorNote>{err}</ErrorNote>
    </div>
  );
}
