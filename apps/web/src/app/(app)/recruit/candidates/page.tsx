'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, post, upload } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { btn, btn2, DataTable, errMsg, FormModal, UploadModal, useList, ErrorNote, inputCls } from '@/components/ui';
import { StatusBadge } from '@/components/breakdown';
import { useMe } from '@/lib/me';
import { formatDate } from '@/lib/format';

const STAGES = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED'];

function Inner() {
  const jobId = useSearchParams().get('jobId') ?? ''; const canWrite = useMe().permissions.includes('recruit.write');
  const [stage, setStage] = useState(''); const [adding, setAdding] = useState(false); const [resumeFor, setResumeFor] = useState(''); const [applyFor, setApplyFor] = useState(''); const [err, setErr] = useState('');
  const [tag, setTag] = useState(''); const [editing, setEditing] = useState<any>(null);
  const apps = useList(() => api(`/recruit/applications?${new URLSearchParams({ ...(jobId && { jobId }), ...(stage && { stage }) })}`), [jobId, stage, applyFor]);
  const cands = useList(() => api(`/recruit/candidates?${new URLSearchParams(tag.trim() ? { tag: tag.trim() } : {})}`), [adding, resumeFor, editing, tag]); const jobs = useList(() => api('/recruit/jobs'), []);
  const openJobs = (jobs.data ?? []).filter((j: any) => j.status === 'OPEN');
  return (
    <div className="space-y-6">
      <Link href="/recruit" className="text-sm text-accent-text">← Job openings</Link>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Candidates</h1>{canWrite && <button className={btn} onClick={() => setAdding(true)}>Add candidate</button>}</div>
      <ErrorNote>{err}</ErrorNote>
      <section className="space-y-2"><div className="flex flex-wrap items-center gap-3"><h2 className="font-medium">Pipeline</h2><select aria-label="Stage" className={inputCls + ' max-w-[12rem]'} value={stage} onChange={(e) => setStage(e.target.value)}><option value="">All stages</option>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></div>
        <DataTable rows={apps.data} error={apps.error} loading empty="No applications" columns={[
          { header: 'Candidate', cell: (a: any) => <Link className="text-accent-text" href={`/recruit/applications/${a.id}`}>{a.candidate.fullName}</Link> }, { header: 'Job', cell: (a: any) => a.job.title }, { header: 'Stage', cell: (a: any) => <StatusBadge status={a.stage} /> }, { header: 'Applied', cell: (a: any) => formatDate(a.createdAt) }]} /></section>
      <section className="space-y-2"><div className="flex flex-wrap items-center gap-3"><h2 className="font-medium">All candidates</h2><input aria-label="Filter by tag" placeholder="Filter by tag" value={tag} maxLength={30} onChange={(e) => setTag(e.target.value)} className={inputCls + ' max-w-[12rem]'} /></div>
        <DataTable rows={cands.data} error={cands.error} loading empty="No candidates yet" columns={[
          { header: 'Name', cell: (c: any) => c.fullName }, { header: 'Email', cell: (c: any) => c.email }, { header: 'Tags', cell: (c: any) => <span>{c.tags.join(', ')}{c.referredBy && <span className="text-faint"> · referred by {c.referredBy}</span>} {canWrite && <button className="text-accent-text" onClick={() => setEditing(c)}>Edit</button>}</span> },
          { header: 'Resume', cell: (c: any) => <span className="flex flex-wrap gap-2">{c.hasResume ? <button className="text-accent-text" onClick={() => downloadFile(`/recruit/candidates/${c.id}/resume`, c.resumeName).catch((e) => setErr(errMsg(e)))}>{c.resumeName}</button> : '—'}{canWrite && <button className="text-accent-text" onClick={() => setResumeFor(c.id)}>Upload</button>}</span> },
          { header: '', cell: (c: any) => canWrite && <button className={btn2} onClick={() => setApplyFor(c.id)}>Add to job</button> }]} /></section>
      {adding && <FormModal title="Add candidate" submitLabel="Add" onClose={() => setAdding(false)} onSubmit={async (v) => { await post('/recruit/candidates', v); }}
        fields={[{ name: 'fullName', label: 'Full name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'phone', label: 'Phone' }, { name: 'source', label: 'Source' }]} />}
      {editing && <FormModal title={`Tags for ${editing.fullName}`} onClose={() => setEditing(null)} initial={{ tags: editing.tags.join(', '), referredBy: editing.referredBy ?? '' }}
        fields={[{ name: 'tags', label: 'Tags, separated by commas (e.g. talent-pool, java)' }, { name: 'referredBy', label: 'Referred by' }]}
        onSubmit={async (v) => { await api(`/recruit/candidates/${editing.id}`, { method: 'PATCH', body: JSON.stringify({ tags: (v.tags ?? '').split(',').map((s) => s.trim()).filter(Boolean), referredBy: v.referredBy ?? '' }) }); }} />}
      {resumeFor && <UploadModal title="Upload resume (PDF, PNG or JPEG)" onClose={() => setResumeFor('')} onSubmit={(fd) => upload(`/recruit/candidates/${resumeFor}/resume`, fd)} />}
      {applyFor && <FormModal title="Add to job" submitLabel="Add" onClose={() => setApplyFor('')} initial={{ jobId }} onSubmit={async (v) => { await post('/recruit/applications', { jobId: v.jobId, candidateId: applyFor }); }}
        fields={[{ name: 'jobId', label: 'Open job', type: 'select', required: true, options: openJobs.map((j: any) => ({ value: j.id, label: `${j.code} ${j.title}` })) }]} />}
    </div>
  );
}
export default function Page() { return <Suspense><Inner /></Suspense>; }
