'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inr, Kpi, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

const NEXT: Record<string, string[]> = { APPLIED: ['SCREENING', 'INTERVIEW', 'REJECTED'], SCREENING: ['INTERVIEW', 'REJECTED'], INTERVIEW: ['OFFER', 'REJECTED'], OFFER: ['REJECTED'] };

export default function Application() {
  const { id } = useParams<{ id: string }>(); const me = useMe(); const can = (p: string) => me.permissions.includes(p);
  const { data: a, error, reload } = useList(() => api(`/recruit/applications/${id}`), [id]);
  const people = useList(() => (can('recruit.write') ? api('/recruit/interviewers') : Promise.resolve([])), [id]);
  const [modal, setModal] = useState<{ kind: 'stage' | 'interview' | 'feedback' | 'hire'; arg?: string } | null>(null); const [err, setErr] = useState('');
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!a) return <p className="text-slate-500">Loading…</p>;
  const close = () => setModal(null);
  const move = async (stage: string) => { setErr(''); if (stage === 'REJECTED' || (stage === 'OFFER' && can('recruit.admin'))) return setModal({ kind: 'stage', arg: stage }); try { await post(`/recruit/applications/${id}/stage`, { stage }); reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <Link href="/recruit/candidates" className="text-sm text-indigo-600">← Candidates</Link>
      <h1 className="text-2xl font-semibold">{a.candidate.fullName} <span className="text-base font-normal text-slate-500">{a.job.title} · {a.stage}</span></h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-3"><Kpi label="Email" value={<span className="text-base">{a.candidate.email}</span>} /><Kpi label="Stage" value={a.stage} />{can('recruit.admin') && <Kpi label="Offered monthly salary" value={a.offeredMonthlyPaise === null ? '—' : inr(a.offeredMonthlyPaise)} />}</section>
      {a.rejectReason && <p className="rounded bg-slate-100 p-2 text-sm">Rejected: {a.rejectReason}</p>}
      {a.employeeId && <p className="text-sm">Hired. <Link className="text-indigo-600" href="/people/employees">See the employee record in People</Link>.</p>}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      {can('recruit.write') && NEXT[a.stage] && <div className="flex flex-wrap gap-2">
        {NEXT[a.stage].map((s) => <button key={s} className={btn2} onClick={() => move(s)}>{s === 'REJECTED' ? 'Reject' : `Move to ${s.toLowerCase()}`}</button>)}
        <button className={btn2} onClick={() => setModal({ kind: 'interview' })}>Schedule interview</button>
        {a.stage === 'OFFER' && can('people.write') && <button className={btn} onClick={() => setModal({ kind: 'hire' })}>Hire</button>}</div>}
      <section><h2 className="mb-2 font-medium">Interviews</h2><DataTable rows={a.interviews} empty="No interviews scheduled" columns={[
        { header: 'When', cell: (i: any) => new Date(i.at).toLocaleString() }, { header: 'Interviewer', cell: (i: any) => i.interviewer }, { header: 'Mode', cell: (i: any) => i.mode }, { header: 'Status', cell: (i: any) => i.status }, { header: 'Rating', cell: (i: any) => i.rating ?? '—' }, { header: 'Recommendation', cell: (i: any) => i.recommendation ?? '—' }, { header: 'Feedback', cell: (i: any) => i.feedback ?? '—' },
        { header: '', cell: (i: any) => i.status === 'SCHEDULED' && (i.interviewerId === me.user.id || can('recruit.admin')) && <button className="text-indigo-600" onClick={() => setModal({ kind: 'feedback', arg: i.id })}>Record feedback</button> }]} /></section>
      {modal?.kind === 'stage' && <FormModal title={modal.arg === 'OFFER' ? 'Make an offer' : 'Reject application'} onClose={close}
        onSubmit={async (v) => { await post(`/recruit/applications/${id}/stage`, { stage: modal.arg, reason: v.reason, offeredMonthlyPaise: v.salary ? Math.round(Number(v.salary) * 100) : undefined }); reload(); }}
        fields={modal.arg === 'OFFER' ? [{ name: 'salary', label: 'Offered monthly salary (₹)', type: 'number' }] : [{ name: 'reason', label: 'Reason', type: 'textarea', required: true }]} />}
      {modal?.kind === 'interview' && <FormModal title="Schedule interview" submitLabel="Schedule" onClose={close} initial={{ mode: 'VIDEO' }}
        onSubmit={async (v) => { await post(`/recruit/applications/${id}/interviews`, { ...v, at: new Date(v.at).toISOString() }); reload(); }}
        fields={[{ name: 'at', label: 'Date', type: 'date', required: true }, { name: 'interviewerId', label: 'Interviewer', type: 'select', required: true, options: (people.data ?? []).map((p: any) => ({ value: p.id, label: p.fullName })) }, { name: 'mode', label: 'Mode', type: 'select', required: true, options: ['VIDEO', 'PHONE', 'ONSITE'].map((s) => ({ value: s, label: s })) }]} />}
      {modal?.kind === 'feedback' && <FormModal title="Interview feedback" onClose={close} initial={{ status: 'DONE' }}
        onSubmit={async (v) => { await post(`/recruit/interviews/${modal.arg}/feedback`, { ...v, rating: v.rating ? Number(v.rating) : undefined }); reload(); }}
        fields={[{ name: 'status', label: 'Outcome', type: 'select', required: true, options: ['DONE', 'CANCELLED'].map((s) => ({ value: s, label: s })) }, { name: 'rating', label: 'Rating (1-5)', type: 'number' }, { name: 'recommendation', label: 'Recommendation', type: 'select', options: ['HIRE', 'HOLD', 'NO_HIRE'].map((s) => ({ value: s, label: s })) }, { name: 'feedback', label: 'Notes', type: 'textarea' }]} />}
      {modal?.kind === 'hire' && <FormModal title="Hire and create employee" submitLabel="Hire" onClose={close} initial={{ joinDate: new Date().toISOString().slice(0, 10), designation: a.job.title }}
        onSubmit={async (v) => { await post(`/recruit/applications/${id}/hire`, v); reload(); }}
        fields={[{ name: 'joinDate', label: 'Joining date', type: 'date', required: true }, { name: 'designation', label: 'Designation' }]} />}
    </div>
  );
}
