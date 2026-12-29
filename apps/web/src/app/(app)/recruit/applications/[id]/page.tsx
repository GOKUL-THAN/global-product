'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inr, Kpi, useList, ErrorNote, Loading } from '@/components/ui';
import { StatusBadge } from '@/components/breakdown';
import { useMe } from '@/lib/me';
import { formatDay, formatDateTime, todayISO, isoDaysFromToday, fromLocalInput } from '@/lib/format';

const NEXT: Record<string, string[]> = { APPLIED: ['SCREENING', 'INTERVIEW', 'REJECTED'], SCREENING: ['INTERVIEW', 'REJECTED'], INTERVIEW: ['OFFER', 'REJECTED'], OFFER: ['REJECTED'] };

export default function Application() {
  const { id } = useParams<{ id: string }>(); const me = useMe(); const can = (p: string) => me.permissions.includes(p);
  const { data: a, error, reload } = useList(() => api(`/recruit/applications/${id}`), [id]);
  const people = useList(() => (can('recruit.write') ? api('/recruit/interviewers') : Promise.resolve([])), [id]);
  const [modal, setModal] = useState<{ kind: 'stage' | 'interview' | 'feedback' | 'hire'; arg?: string } | null>(null); const [err, setErr] = useState('');
  const offer = useList(() => (can('recruit.admin') ? api(`/recruit/applications/${id}/offer`) : Promise.resolve(null)), [id]); const [writing, setWriting] = useState<'offer' | 'email' | null>(null); const [note, setNote] = useState('');
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!a) return <Loading />;
  const close = () => setModal(null);
  const move = async (stage: string) => { setErr(''); if (stage === 'REJECTED' || (stage === 'OFFER' && can('recruit.admin'))) return setModal({ kind: 'stage', arg: stage }); try { await post(`/recruit/applications/${id}/stage`, { stage }); reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <Link href="/recruit/candidates" className="text-sm text-accent-text">← Candidates</Link>
      <h1 className="break-words text-2xl font-semibold">{a.candidate.fullName} <span className="text-base font-normal text-faint">{a.job.title} · {a.stage}</span></h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-3"><Kpi label="Email" value={<span className="break-all text-base">{a.candidate.email}</span>} /><Kpi label="Stage" value={a.stage} />{can('recruit.admin') && <Kpi label="Offered monthly salary" value={a.offeredMonthlyPaise === null ? '—' : inr(a.offeredMonthlyPaise)} />}</section>
      {a.rejectReason && <p className="rounded bg-subtle p-2 text-sm">Rejected: {a.rejectReason}</p>}
      {a.employeeId && <p className="text-sm">Hired. <Link className="text-accent-text" href="/people/employees">See the employee record in People</Link>.</p>}
      <ErrorNote>{err}</ErrorNote>
      {can('recruit.write') && NEXT[a.stage] && <div className="flex flex-wrap gap-2">
        {NEXT[a.stage].map((s) => <button key={s} className={btn2} onClick={() => move(s)}>{s === 'REJECTED' ? 'Reject' : `Move to ${s.toLowerCase()}`}</button>)}
        <button className={btn2} onClick={() => setModal({ kind: 'interview' })}>Schedule interview</button>
        {a.stage === 'OFFER' && can('people.write') && <button className={btn} onClick={() => setModal({ kind: 'hire' })}>Hire</button>}</div>}
      {can('recruit.write') && <div className="flex flex-wrap items-center gap-2"><button className={btn2} onClick={() => setWriting('email')}>Email candidate</button>{a.stage === 'OFFER' && can('recruit.admin') && <button className={btn2} onClick={() => setWriting('offer')}>Send offer</button>}
        {offer.data?.offer && <span className="text-sm">Offer {offer.data.offer.status.toLowerCase()} · joining {formatDay(offer.data.offer.joinDate)}</span>}{note && <span role="status" className="text-sm text-success">{note}</span>}</div>}
      {writing === 'email' && <FormModal title={`Email ${a.candidate.fullName}`} submitLabel="Send" onClose={() => setWriting(null)} fields={[{ name: 'subject', label: 'Subject', required: true }, { name: 'body', label: 'Message', type: 'textarea', required: true }]} onSubmit={async (v) => { const r = await post(`/recruit/candidates/${a.candidate.id}/email`, v); setNote(r.sent ? 'Email sent' : 'Email queued for retry'); }} />}
      {writing === 'offer' && <FormModal title="Send offer" submitLabel="Send" onClose={() => setWriting(null)} initial={{ designation: a.job.title, expiresOn: isoDaysFromToday(7) }} fields={[{ name: 'designation', label: 'Designation', required: true }, { name: 'salary', label: 'Monthly gross salary (₹)', type: 'number', required: true }, { name: 'joinDate', label: 'Joining date', type: 'date', required: true }, { name: 'expiresOn', label: 'Reply by', type: 'date', required: true }, { name: 'message', label: 'Message', type: 'textarea' }]}
        onSubmit={async (v) => { await post(`/recruit/applications/${id}/offer`, { designation: v.designation, monthlyPaise: Math.round(Number(v.salary) * 100), joinDate: v.joinDate, expiresOn: v.expiresOn, message: v.message }); offer.reload(); reload(); }} />}
      <section><h2 className="mb-2 font-medium">Interviews</h2><DataTable rows={a.interviews} empty="No interviews scheduled" columns={[
        { header: 'When', cell: (i: any) => formatDateTime(i.at) }, { header: 'Interviewer', cell: (i: any) => i.interviewer }, { header: 'Mode', cell: (i: any) => i.mode }, { header: 'Status', cell: (i: any) => <StatusBadge status={i.status} /> }, { header: 'Rating', cell: (i: any) => i.rating ?? '—' }, { header: 'Recommendation', cell: (i: any) => i.recommendation ?? '—' }, { header: 'Scores', cell: (i: any) => i.scores?.map((x: any) => `${x.criterion}: ${x.score}`).join(', ') || '—' }, { header: 'Feedback', cell: (i: any) => i.feedback ?? '—' },
        { header: '', cell: (i: any) => i.status === 'SCHEDULED' && (i.interviewerId === me.user.id || can('recruit.admin')) && <button className="text-accent-text" onClick={() => setModal({ kind: 'feedback', arg: i.id })}>Record feedback</button> }]} /></section>
      {modal?.kind === 'stage' && <FormModal title={modal.arg === 'OFFER' ? 'Make an offer' : 'Reject application'} onClose={close}
        onSubmit={async (v) => { await post(`/recruit/applications/${id}/stage`, { stage: modal.arg, reason: v.reason, offeredMonthlyPaise: v.salary ? Math.round(Number(v.salary) * 100) : undefined }); reload(); }}
        fields={modal.arg === 'OFFER' ? [{ name: 'salary', label: 'Offered monthly salary (₹)', type: 'number' }] : [{ name: 'reason', label: 'Reason', type: 'textarea', required: true }]} />}
      {modal?.kind === 'interview' && <FormModal title="Schedule interview" submitLabel="Schedule" onClose={close} initial={{ mode: 'VIDEO' }}
        onSubmit={async (v) => { await post(`/recruit/applications/${id}/interviews`, { ...v, at: fromLocalInput(v.at) }); reload(); }}
        fields={[{ name: 'at', label: 'Date', type: 'date', required: true }, { name: 'interviewerId', label: 'Interviewer', type: 'select', required: true, options: (people.data ?? []).map((p: any) => ({ value: p.id, label: p.fullName })) }, { name: 'mode', label: 'Mode', type: 'select', required: true, options: ['VIDEO', 'PHONE', 'ONSITE'].map((s) => ({ value: s, label: s })) }]} />}
      {modal?.kind === 'feedback' && <FormModal title="Interview feedback" onClose={close} initial={{ status: 'DONE' }}
        onSubmit={async (v) => { await post(`/recruit/interviews/${modal.arg}/feedback`, { status: v.status, recommendation: v.recommendation, feedback: v.feedback, rating: v.rating ? Number(v.rating) : undefined, scores: (a.job.scorecard ?? []).flatMap((c: string, n: number) => (v[`score${n}`] ? [{ criterion: c, score: Number(v[`score${n}`]) }] : [])) }); reload(); }}
        fields={[{ name: 'status', label: 'Outcome', type: 'select', required: true, options: ['DONE', 'CANCELLED'].map((s) => ({ value: s, label: s })) }, { name: 'rating', label: 'Rating (1-5)', type: 'number' }, ...(a.job.scorecard ?? []).map((c: string, n: number) => ({ name: `score${n}`, label: `${c} (1-5)`, type: 'number' as const })), { name: 'recommendation', label: 'Recommendation', type: 'select', options: ['HIRE', 'HOLD', 'NO_HIRE'].map((s) => ({ value: s, label: s })) }, { name: 'feedback', label: 'Notes', type: 'textarea' }]} />}
      {modal?.kind === 'hire' && <FormModal title="Hire and create employee" submitLabel="Hire" onClose={close} initial={{ joinDate: todayISO(), designation: a.job.title }}
        onSubmit={async (v) => { await post(`/recruit/applications/${id}/hire`, v); reload(); }}
        fields={[{ name: 'joinDate', label: 'Joining date', type: 'date', required: true }, { name: 'designation', label: 'Designation' }]} />}
    </div>
  );
}
