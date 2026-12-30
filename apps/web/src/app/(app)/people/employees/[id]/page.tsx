'use client';
import { CustomFields } from '@/components/custom-fields';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, FormModal, inr, useList, ErrorNote, Loading, Empty } from '@/components/ui';
import { useMe } from '@/lib/me';
import { EmployeeExtras } from '@/components/employee-extras';
import { formatDay } from '@/lib/format';

export default function EmployeePage() {
  const { id } = useParams<{ id: string }>(); const me = useMe(); const isAdmin = me.permissions.includes('people.admin'); const canEdit = me.permissions.includes('people.write');
  const { data: e, error, reload } = useList(() => api(`/people/employees/${id}`), [id]); const [edit, setEdit] = useState(false); const [exiting, setExiting] = useState(false);
  const bal = useList(() => api(`/people/leave/balances?employeeId=${id}`), [id]); const deps = useList(() => api('/people/departments'), []);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!e) return <Loading />;
  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-4 border-b py-1"><dt className="text-faint">{k}</dt><dd className="min-w-0 break-words text-right">{v ?? '—'}</dd></div>;
  return (
    <div className="space-y-4"><Link href="/people/employees" className="text-sm text-accent-text">← Employees</Link>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{e.fullName} <span className="text-base font-normal text-faint">{e.code} · {e.status}</span></h1>
        {canEdit && e.status === 'ACTIVE' && <span className="flex flex-wrap gap-2"><button className={btn2} onClick={() => setEdit(true)}>Edit</button><button className={btn2} onClick={() => setExiting(true)}>Record exit</button></span>}</div>
      <dl className="max-w-xl text-sm">{row('Email', e.email)}{row('Phone', e.phone)}{row('Designation', e.designation)}{row('Department', e.department)}{row('Reports to', e.manager)}{row('Type', e.employmentType)}{row('Location', e.workLocation)}{row('Joined', e.joinDate && formatDay(e.joinDate))}{e.exitDate && row('Exited', formatDay(e.exitDate))}
        {e.monthlyGrossPaise !== undefined && row('Monthly gross', inr(Number(e.monthlyGrossPaise)))}{e.dob !== undefined && row('Date of birth', e.dob && formatDay(e.dob))}</dl>
      <section><h2 className="mb-1 font-medium">Leave balance ({new Date().getFullYear()})</h2>{!bal.data?.items.length ? <Empty>No balances.</Empty> : <ul className="text-sm">{bal.data.items.map((b: any) => <li key={b.leaveTypeId}>{b.name}: {b.availableHalfDays / 2} available ({b.usedHalfDays / 2} used, {b.pendingHalfDays / 2} pending)</li>)}</ul>}</section>
      <EmployeeExtras id={id} isAdmin={isAdmin} />
      {edit && <FormModal title="Edit employee" onClose={() => setEdit(false)} initial={{ fullName: e.fullName, phone: e.phone ?? '', designation: e.designation ?? '', departmentId: e.departmentId ?? '', workLocation: e.workLocation ?? '', ...(isAdmin && e.monthlyGrossPaise !== undefined ? { salary: String(Number(e.monthlyGrossPaise) / 100) } : {}) }}
        onSubmit={async (v) => { await api(`/people/employees/${id}`, { method: 'PATCH', body: JSON.stringify({ fullName: v.fullName, phone: v.phone ?? null, designation: v.designation ?? null, departmentId: v.departmentId ?? null, workLocation: v.workLocation ?? null, monthlyGrossPaise: isAdmin && v.salary ? Math.round(Number(v.salary) * 100) : undefined }) }); reload(); }}
        fields={[{ name: 'fullName', label: 'Full name', required: true }, { name: 'phone', label: 'Phone' }, { name: 'designation', label: 'Designation' }, { name: 'departmentId', label: 'Department', type: 'select', options: (deps.data ?? []).map((d: any) => ({ value: d.id, label: d.name })) }, { name: 'workLocation', label: 'Work location' }, ...(isAdmin ? [{ name: 'salary', label: 'Monthly gross salary (₹)', type: 'number' as const }] : [])]} />}
      {exiting && <FormModal title="Record exit" submitLabel="Record exit" onClose={() => setExiting(false)} onSubmit={async (v) => { await post(`/people/employees/${id}/exit`, { exitDate: v.exitDate }); reload(); }} fields={[{ name: 'exitDate', label: 'Last working date', type: 'date', required: true }]} />}
      <CustomFields entity="employee" recordId={e.id} />
    </div>
  );
}
