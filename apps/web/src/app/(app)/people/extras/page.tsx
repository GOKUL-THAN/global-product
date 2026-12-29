'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, inr, useList, type Field } from '@/components/ui';
import { StatusBadge } from '@/components/breakdown';
import { csv, paise, Section, today, useRun, WhenReady } from '@/components/feature';
import { useMe } from '@/lib/me';
import { formatDay } from '@/lib/format';

type Form = { title: string; fields: Field[]; submit: (v: Record<string, string>) => Promise<unknown>; initial?: Record<string, string> };

export default function PeopleExtras() {
  const me = useMe(); const isHr = me.permissions.includes('people.write'), isAdmin = me.permissions.includes('people.admin');
  const [form, setForm] = useState<Form | null>(null);
  const extras = useList<any>(() => (isAdmin ? api('/people/pay-extras') : Promise.resolve({ items: [] })), []);
  const comps = useList<any>(() => api('/people/comp-offs'), []);
  const courses = useList<any>(() => api('/people/courses'), []);
  const rule = useList<any>(() => (isHr ? api('/people/attendance-rule') : Promise.resolve(null)), []);
  const emps = useList<any>(() => (isHr ? api('/people/employees?status=ACTIVE&pageSize=100') : Promise.resolve(null)), []);
  const types = useList<any>(() => api('/people/leave/types'), []);
  const reload = () => { extras.reload(); comps.reload(); courses.reload(); rule.reload(); };
  const { run, note } = useRun(reload);
  const people = (emps.data?.items ?? []).map((e: any) => ({ value: e.id, label: e.fullName }));
  const leaveTypes = (types.data?.items ?? types.data ?? []).map((t: any) => ({ value: t.id, label: t.name }));
  const open = (title: string, fields: Field[], submit: Form['submit'], initial?: Record<string, string>) => setForm({ title, fields, submit, initial });

  return (
    <WhenReady lists={[emps, types]}>
      <h1 className="text-2xl font-semibold">Comp-offs, training & pay extras</h1>
      {note}
      <Section title="Compensatory off" action={<button className={btn} onClick={() => open('Claim a comp-off', [{ name: 'date', label: 'Day you worked', type: 'date', required: true }, { name: 'halfDays', label: 'How much', type: 'select', required: true, options: [{ value: '1', label: 'Half day' }, { value: '2', label: 'Full day' }] }, { name: 'reason', label: 'Reason', required: true }], (v) => post('/people/comp-offs', { date: v.date, halfDays: Number(v.halfDays), reason: v.reason }), { date: today() })}>Claim</button>}>
        <DataTable rows={comps.data?.items ?? null} error={comps.error} empty="No claims" columns={[
          { header: 'Person', cell: (r: any) => r.employee }, { header: 'Date', cell: (r: any) => formatDay(r.date) }, { header: 'Days', cell: (r: any) => r.halfDays / 2 }, { header: 'Reason', cell: (r: any) => r.reason }, { header: 'Status', cell: (r: any) => <StatusBadge status={r.status} /> },
          { header: '', key: 'a', cell: (r: any) => r.status === 'PENDING' && !r.mine && <span className="flex flex-wrap gap-2"><button className={btn2} onClick={() => run(() => post(`/people/comp-offs/${r.id}/approve`), 'Approved')}>Approve</button><button className={btn2} onClick={() => run(() => post(`/people/comp-offs/${r.id}/reject`), 'Rejected')}>Reject</button></span> },
        ]} />
      </Section>

      <Section title="Training" action={isHr && <button className={btn2} onClick={() => open('New course', [{ name: 'title', label: 'Title', required: true }, { name: 'startsOn', label: 'Starts on', type: 'date' }, { name: 'seats', label: 'Seats', type: 'number' }, { name: 'description', label: 'Description', type: 'textarea' }], (v) => post('/people/courses', { title: v.title, startsOn: v.startsOn, seats: v.seats ? Number(v.seats) : undefined, description: v.description }))}>Add course</button>}>
        <DataTable rows={courses.data?.items ?? null} error={courses.error} empty="No courses" columns={[
          { header: 'Course', cell: (r: any) => r.title }, { header: 'Starts', cell: (r: any) => r.startsOn ? formatDay(r.startsOn) : '' }, { header: 'Enrolled', cell: (r: any) => `${r.taken}${r.seats ? ` / ${r.seats}` : ''}` },
          { header: 'People', cell: (r: any) => <ul>{r.enrolments.map((e: any) => <li key={e.id}>{e.employee} · {e.status}{e.status !== 'COMPLETED' && <button className="ml-2 text-accent-text" onClick={() => run(() => post(`/people/enrolments/${e.id}/complete`), 'Marked complete')}>complete</button>}</li>)}</ul> },
          { header: '', key: 'a', cell: (r: any) => <span className="flex flex-wrap gap-2">
            {r.mine ? <button className={btn2} onClick={() => run(() => api(`/people/enrolments/${r.mine.id}`, { method: 'DELETE' }), 'Withdrawn')}>Withdraw</button> : <button className={btn2} onClick={() => run(() => post(`/people/courses/${r.id}/enrol`), 'Enrolled')}>Enrol me</button>}
            {isHr && <button className={btn2} onClick={() => open('Enrol someone', [{ name: 'employeeId', label: 'Person', type: 'select', required: true, options: people }], (v) => post(`/people/courses/${r.id}/enrol`, { employeeId: v.employeeId }))}>Enrol…</button>}
          </span> },
        ]} />
      </Section>

      {isAdmin && <Section title="Leave encashment and other pay extras (paid with the next payroll)" action={<button className={btn2} onClick={() => open('Encash leave', [{ name: 'employeeId', label: 'Person', type: 'select', required: true, options: people }, { name: 'leaveTypeId', label: 'Leave type', type: 'select', required: true, options: leaveTypes }, { name: 'year', label: 'Year', type: 'number', required: true }, { name: 'days', label: 'Days', type: 'number', required: true }, { name: 'amount', label: 'Amount (₹, blank to work it out from salary)', type: 'number' }], (v) => post('/people/leave/encash', { employeeId: v.employeeId, leaveTypeId: v.leaveTypeId, year: Number(v.year), halfDays: Math.round(Number(v.days) * 2), amountPaise: v.amount ? paise(v.amount) : undefined }), { year: String(new Date().getFullYear()) })}>Encash leave</button>}>
        <DataTable rows={extras.data?.items ?? null} error={extras.error} empty="Nothing waiting" columns={[
          { header: 'Person', cell: (r: any) => r.employee }, { header: 'What', cell: (r: any) => r.label ?? r.kind }, { header: 'Amount', cell: (r: any) => inr(Number(r.amountPaise)) }, { header: 'Status', cell: (r: any) => <StatusBadge status={r.runId ? 'Paid' : 'Waiting'} /> },
          { header: '', key: 'a', cell: (r: any) => !r.runId && <button className={btn2} onClick={() => run(() => api(`/people/pay-extras/${r.id}`, { method: 'DELETE' }), 'Removed')}>Remove</button> },
        ]} />
      </Section>}

      {isHr && rule.data && <Section title="Where people may check in">
        <p className="text-sm text-muted">{rule.data.enforce ? 'Enforced.' : 'Not enforced.'} Office IPs: {rule.data.allowedIps.join(', ') || 'none'} · Location: {rule.data.latitude != null ? `${rule.data.latitude}, ${rule.data.longitude} (${rule.data.radiusM} m)` : 'none'}</p>
        {isAdmin && <button className={btn2} onClick={() => open('Check-in rule', [{ name: 'enforce', label: 'Enforce', type: 'select', required: true, options: [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }] }, { name: 'ips', label: 'Allowed office IP addresses (comma separated)', type: 'textarea' }, { name: 'latitude', label: 'Office latitude', type: 'number' }, { name: 'longitude', label: 'Office longitude', type: 'number' }, { name: 'radiusM', label: 'Radius (metres)', type: 'number' }], (v) => api('/people/attendance-rule', { method: 'PUT', body: JSON.stringify({ enforce: v.enforce === 'yes', allowedIps: csv(v.ips), latitude: v.latitude ? Number(v.latitude) : undefined, longitude: v.longitude ? Number(v.longitude) : undefined, radiusM: v.radiusM ? Number(v.radiusM) : undefined }) }), { enforce: rule.data.enforce ? 'yes' : 'no', ips: rule.data.allowedIps.join(', '), latitude: String(rule.data.latitude ?? ''), longitude: String(rule.data.longitude ?? ''), radiusM: String(rule.data.radiusM) })}>Change</button>}
      </Section>}
      {form && <FormModal title={form.title} fields={form.fields} initial={form.initial} onClose={() => setForm(null)} onSubmit={async (v) => { await form.submit(v); reload(); }} />}
    </WhenReady>
  );
}
