'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, Kpi, useList, ErrorNote, inputCls } from '@/components/ui';
import { StatusBadge } from '@/components/breakdown';
import { useMe } from '@/lib/me';

const lines = (v?: string) => (v ?? '').split('\n').map((x) => x.trim()).filter(Boolean);

export default function Jobs() {
  const me = useMe();
  const canWrite = me.permissions.includes('recruit.write');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [err, setErr] = useState('');
  const jobs = useList(() => api('/recruit/jobs'), [creating, editing]);
  const report = useList(() => api('/recruit/report'), [jobs.data]);
  const depts = useList(() => (api('/recruit/departments')), []);
  const orgSlug = me.organizations.find((o) => o.id === me.organizationId)?.slug;

  const fields = [
    { name: 'title', label: 'Job title', required: true },
    ...(depts.data?.length
      ? [{ name: 'departmentId', label: 'Department', type: 'select' as const, options: depts.data.map((d: any) => ({ value: d.id, label: d.name })) }]
      : []),
    { name: 'location', label: 'Location' },
    { name: 'employmentType', label: 'Employment type', type: 'select' as const, required: true, options: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'].map((s) => ({ value: s, label: s })) },
    { name: 'openings', label: 'Openings', type: 'number' as const, required: true },
    { name: 'description', label: 'Description', type: 'textarea' as const },
    { name: 'scorecard', label: 'Interview scorecard, one criterion per line', type: 'textarea' as const },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Job openings</h1>
        <div className="flex flex-wrap items-center gap-3">
          {orgSlug && <Link className="text-sm text-accent-text" href={`/careers/${orgSlug}`} target="_blank">Public careers portal ↗</Link>}
          <Link className="text-sm text-accent-text" href="/recruit/candidates">Candidates</Link>
          {canWrite && <button className={btn} onClick={() => setCreating(true)}>New job</button>}
        </div>
      </div>
      {report.data && <section className="grid grid-cols-1 gap-4 sm:grid-cols-3"><Kpi label="Open jobs" value={report.data.openJobs} /><Kpi label="Hires" value={report.data.hires} /><Kpi label="Average days to hire" value={report.data.avgDaysToHire ?? '—'} /></section>}
      <ErrorNote>{err}</ErrorNote>
      <DataTable rows={jobs.data} error={jobs.error} loading empty="No jobs yet" columns={[
        { header: 'Code', cell: (j: any) => j.code },
        { header: 'Title', cell: (j: any) => <Link className="text-accent-text" href={`/recruit/candidates?jobId=${j.id}`}>{j.title}</Link> },
        { header: 'Openings', cell: (j: any) => `${j.hired} of ${j.openings} filled` },
        { header: 'Applications', cell: (j: any) => j.applications },
        { header: 'Status', cell: (j: any) => canWrite ? <select aria-label={`Status of ${j.title}`} className={inputCls + ' min-w-32'} value={j.status} onChange={async (e) => { setErr(''); try { await api(`/recruit/jobs/${j.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) }); jobs.reload(); } catch (x) { setErr(errMsg(x)); } }}>{['OPEN', 'ON_HOLD', 'CLOSED'].map((s) => <option key={s}>{s}</option>)}</select> : <StatusBadge status={j.status} /> },
        { header: '', cell: (j: any) => canWrite && <button className="text-accent-text" onClick={() => setEditing(j)}>Edit</button> },
      ]} />
      {creating && <FormModal title="New job" submitLabel="Create" onClose={() => setCreating(false)} initial={{ openings: '1', employmentType: 'FULL_TIME' }}
        onSubmit={async (v) => { await post('/recruit/jobs', { ...v, openings: Number(v.openings), scorecard: lines(v.scorecard) }); }}
        fields={fields} />}
      {editing && <FormModal title={`Edit ${editing.code}`} submitLabel="Save" onClose={() => setEditing(null)}
        initial={{ title: editing.title, departmentId: editing.departmentId ?? '', location: editing.location ?? '', employmentType: editing.employmentType ?? 'FULL_TIME', openings: String(editing.openings), description: editing.description ?? '', scorecard: (editing.scorecard ?? []).join('\n') }}
        onSubmit={async (v) => { await api(`/recruit/jobs/${editing.id}`, { method: 'PATCH', body: JSON.stringify({ ...v, openings: Number(v.openings), scorecard: lines(v.scorecard) }) }); }}
        fields={fields} />}
    </div>
  );
}
