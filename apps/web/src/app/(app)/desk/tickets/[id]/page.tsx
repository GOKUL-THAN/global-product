'use client';
import { CustomFields } from '@/components/custom-fields';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { TicketExtras } from '@/components/desk-extras';

// The viewer's own timezone, not the UTC the server sends.
const when = (s?: string | null) => (s ? new Date(s).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const badge = (s: { state: string; dueAt: string | null }) => (s.state === 'NONE' ? '—' : <span className={s.state === 'BREACHED' ? 'text-red-700' : s.state === 'MET' ? 'text-green-700' : ''}>{s.state.toLowerCase()} (due {when(s.dueAt)})</span>);

export default function TicketPage() {
  const { id } = useParams<{ id: string }>(); const me = useMe(); const canWrite = me.permissions.includes('desk.write');
  const canDraft = me.products.some((p) => p.key === 'ai') && me.permissions.includes('ai.read'); const [drafting, setDrafting] = useState(false);
  const { data: t, error, reload } = useList(() => api(`/desk/tickets/${id}`), [id]);
  const agents = useList(() => (canWrite ? api('/desk/agents') : Promise.resolve([])), []); const canned = useList(() => (canWrite ? api('/desk/canned') : Promise.resolve([])), []);
  const [kind, setKind] = useState<'REPLY' | 'NOTE' | 'CUSTOMER'>('REPLY'); const [body, setBody] = useState(''); const [setStatus, setSetStatus] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(errMsg(e)); } };
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!t) return <p className="text-slate-500">Loading…</p>;
  const closed = t.status === 'CLOSED';
  return (
    <div className="space-y-4"><Link href="/desk/tickets" className="text-sm text-indigo-600">← Tickets</Link>
      <h1 className="text-2xl font-semibold">{t.subject} <span className="text-base font-normal text-slate-500">{t.code} · {t.status.replace('_', ' ')}</span></h1>
      <div className="grid gap-4 md:grid-cols-3">
        <section className="space-y-3 md:col-span-2"><h2 className="font-medium">Conversation</h2>
          <ul className="space-y-2">{t.messages.map((m: any) => <li key={m.id} className={`rounded-lg p-3 text-sm ring-1 ${m.kind === 'NOTE' ? 'bg-amber-50 ring-amber-200' : m.kind === 'REPLY' ? 'bg-indigo-50 ring-indigo-200' : 'bg-white ring-slate-200'}`}>
            <div className="mb-1 text-xs text-slate-500"><b>{m.authorName}</b> · {m.kind === 'NOTE' ? 'Internal note' : m.kind === 'REPLY' ? 'Reply sent to customer' : 'Customer'} · {when(m.createdAt)}{m.kind !== 'NOTE' && me.permissions.includes('desk.write') && <button className="ml-2 text-indigo-600" onClick={() => { const subject = prompt('Subject for the new ticket')?.trim(); if (subject) run(() => post(`/desk/tickets/${id}/split`, { messageId: m.id, subject })); }}>Split to new ticket</button>}</div><p className="whitespace-pre-wrap">{m.body}</p></li>)}</ul>
          {canWrite && !closed && <div className="space-y-2 rounded-lg bg-white p-3 ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center gap-2 text-sm"><select aria-label="Message type" value={kind} onChange={(e) => setKind(e.target.value as any)} className={inputCls + ' max-w-[16rem]'}><option value="REPLY">Reply to customer (emailed)</option><option value="NOTE">Internal note</option><option value="CUSTOMER">Log customer reply</option></select>
              {kind === 'REPLY' && <select aria-label="Set status after reply" value={setStatus} onChange={(e) => setSetStatus(e.target.value)} className={inputCls + ' max-w-[14rem]'}><option value="">Keep waiting on customer</option><option value="RESOLVED">Resolve</option><option value="ON_HOLD">On hold</option><option value="OPEN">Keep open</option></select>}
              {kind === 'REPLY' && canDraft && <button type="button" className="text-indigo-600 disabled:opacity-50" disabled={drafting} onClick={async () => { setDrafting(true); await run(async () => { const r = await post(`/ai/tickets/${id}/reply-draft`); setBody((b) => (b ? `${b}\n${r.draft}` : r.draft)); }); setDrafting(false); }}>{drafting ? 'Drafting…' : 'Draft with AI'}</button>}
              {kind === 'REPLY' && !!canned.data?.length && <select aria-label="Insert canned reply" value="" onChange={(e) => { const c = canned.data.find((x: any) => x.id === e.target.value); if (c) setBody(body ? `${body}\n${c.body}` : c.body); }} className={inputCls + ' max-w-[14rem]'}><option value="">Insert canned reply…</option>{canned.data.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</div>
            <textarea aria-label="Message" value={body} onChange={(e) => setBody(e.target.value)} rows={4} className={inputCls} />
            <button className={btn} disabled={!body.trim() || busy} onClick={async () => { setBusy(true); await run(async () => { await post(`/desk/tickets/${id}/messages`, { kind, body, setStatus: kind === 'REPLY' && setStatus ? setStatus : undefined }); setBody(''); setSetStatus(''); }); setBusy(false); }}>{kind === 'REPLY' ? 'Send reply' : kind === 'NOTE' ? 'Add note' : 'Log customer reply'}</button></div>}
          {closed && <p className="text-sm text-slate-600">This ticket is closed and can no longer be changed. Create a new ticket for follow-ups.</p>}
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}</section>
        <aside className="space-y-3 text-sm"><h2 className="font-medium">Details</h2>
          <dl className="space-y-1"><div><dt className="text-slate-500">Requester</dt><dd>{t.requesterName} ({t.requesterEmail}){t.requesterOtherTickets > 0 && ` · ${t.requesterOtherTickets} other ticket(s)`}</dd></div><div><dt className="text-slate-500">Channel · Category</dt><dd>{t.channel} · {t.category ?? '—'}</dd></div>
            <div><dt className="text-slate-500">First response</dt><dd>{badge(t.sla.firstResponse)}</dd></div><div><dt className="text-slate-500">Resolution</dt><dd>{badge(t.sla.resolution)}</dd></div>{t.reopenCount > 0 && <div><dt className="text-slate-500">Reopened</dt><dd>{t.reopenCount}×</dd></div>}</dl>
          {canWrite && !closed && <div className="space-y-2">
            <label className="block">Status<select aria-label="Status" value={t.status} onChange={(e) => run(() => post(`/desk/tickets/${id}/status`, { status: e.target.value }))} className={inputCls}>{[t.status, ...t.allowedStatuses].map((s: string) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</select></label>
            <label className="block">Priority<select aria-label="Priority" value={t.priority} onChange={(e) => run(() => api(`/desk/tickets/${id}`, { method: 'PATCH', body: JSON.stringify({ priority: e.target.value }) }))} className={inputCls}>{['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className="block">Assignee<select aria-label="Assignee" value={t.assigneeId ?? ''} onChange={(e) => run(() => post(`/desk/tickets/${id}/assign`, { assigneeId: e.target.value || null }))} className={inputCls}><option value="">Unassigned</option>{(agents.data ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.fullName}</option>)}</select></label></div>}
          <TicketExtras ticket={t} canWrite={canWrite} onChange={reload} />
        </aside></div>
      <CustomFields entity="ticket" recordId={t.id} />
    </div>
  );
}
