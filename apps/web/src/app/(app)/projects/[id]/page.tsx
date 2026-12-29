'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inr, inputCls, Kpi, Modal, useList } from '@/components/ui';
import { hm, STATUSES, statusLabel } from '@/lib/proj';
import { useMe } from '@/lib/me';
import { PlanTab, TaskLinks } from '@/components/project-planning';
import { TaskFiles } from '@/components/task-files';

const TABS = ['Overview', 'Tasks', 'Plan', 'Time', 'Team', 'Billing'] as const;
export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>(); const [tab, setTab] = useState<(typeof TABS)[number]>('Overview'); const [msg, setMsg] = useState('');
  const { data: p, error, reload } = useList(() => api(`/projects/${id}`), [id]);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!p) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-4">
      <div><Link href="/projects" className="text-sm text-indigo-600">← Projects</Link><h1 className="text-2xl font-semibold">{p.name} <span className="text-base font-normal text-slate-500">{p.code} · {p.status}</span></h1>{p.clientName && <p className="text-sm text-slate-600">Client: {p.clientName}</p>}</div>
      <div role="tablist" className="flex gap-1 border-b">{TABS.filter((t) => t !== 'Billing' || p.canManage).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm ${tab === t ? 'border-b-2 border-indigo-600 font-medium text-indigo-700' : 'text-slate-600'}`}>{t}</button>)}</div>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      {tab === 'Overview' && <Overview p={p} reload={reload} setMsg={setMsg} />}
      {tab === 'Tasks' && <Tasks p={p} />}
      {tab === 'Plan' && <PlanTab p={p} />}
      {tab === 'Time' && <TimeTab p={p} />}
      {tab === 'Team' && <Team p={p} reload={reload} />}
      {tab === 'Billing' && p.canManage && <Billing p={p} />}
    </div>
  );
}

function Overview({ p, reload, setMsg }: { p: any; reload: () => void; setMsg: (s: string) => void }) {
  const { data: s } = useList(() => api(`/projects/${p.id}/summary`), [p.id, p.status]);
  async function setStatus(status: string) { setMsg(''); try { await api(`/projects/${p.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); reload(); } catch (e) { setMsg(errMsg(e)); } }
  if (!s) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-4">
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4"><Kpi label="Hours logged" value={hm(s.loggedMinutes)} /><Kpi label={s.budgetUsedPct === null ? 'Budget (none set)' : `Budget used${s.overBudget ? ' — OVER' : ''}`} value={s.budgetUsedPct === null ? '—' : `${s.budgetUsedPct}%`} />
        <Kpi label="Approved, not yet invoiced" value={inr(s.unbilledAmountPaise)} /><Kpi label="Invoiced" value={inr(s.invoicedAmountPaise)} /><Kpi label={`Approved expenses (${s.expenseClaims})`} value={inr(s.expensesPaise)} /></section>
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-2 font-medium">Tasks</h2><ul className="text-sm">{STATUSES.map((st) => <li key={st} className="flex justify-between"><span>{statusLabel[st]}</span><span>{s.tasks[st]}</span></li>)}</ul></div>
        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-2 font-medium">Time by person</h2>{!s.people.length ? <p className="text-sm text-slate-500">No time logged yet.</p> : <ul className="text-sm">{s.people.map((x: any) => <li key={x.userId} className="flex justify-between"><span>{x.name}</span><span>{hm(x.minutes)}</span></li>)}</ul>}</div></section>
      {p.canManage && <label className="block max-w-xs text-sm">Project status<select aria-label="Project status" value={p.status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>{['ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'].map((x) => <option key={x}>{x}</option>)}</select></label>}
      {p.description && <p className="max-w-2xl text-sm text-slate-700">{p.description}</p>}
    </div>
  );
}

function Tasks({ p }: { p: any }) {
  const me = useMe(); const { data, error, reload } = useList(() => api(`/projects/${p.id}/tasks`), [p.id]);
  const [creating, setCreating] = useState(false); const milestones = useList<any>(() => api(`/projects/${p.id}/milestones`), [p.id, creating]); const [open, setOpen] = useState<string | null>(null); const [err, setErr] = useState('');
  const members = p.members.map((m: any) => ({ value: m.userId, label: m.fullName }));
  async function move(t: any, status: string) { setErr(''); try { await api(`/projects/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); reload(); } catch (e) { setErr(errMsg(e)); } }
  return (
    <div className="space-y-3"><div className="flex justify-between"><h2 className="font-medium">Task board</h2>{p.canManage && <button className={btn} onClick={() => setCreating(true)}>New task</button>}</div>
      {(error || err) && <p role="alert" className="text-sm text-red-600">{error || err}</p>}
      <div className="grid gap-3 md:grid-cols-4">{STATUSES.map((st) => <div key={st} className="rounded-lg bg-slate-100 p-2" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const t = data?.items.find((x: any) => x.id === e.dataTransfer.getData('text/task')); if (t && t.status !== st) move(t, st); }}><h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">{statusLabel[st]} ({(data?.items ?? []).filter((t: any) => t.status === st).length})</h3>
        <div className="space-y-2">{(data?.items ?? []).filter((t: any) => t.status === st).map((t: any) => (
          <article key={t.id} draggable={p.canManage || t.assigneeId === me.user.id} onDragStart={(e) => e.dataTransfer.setData('text/task', t.id)} className="rounded-md bg-white p-2 text-sm shadow-sm"><button className="text-left font-medium text-indigo-700" onClick={() => setOpen(t.id)}>#{t.number} {t.title}</button>
            <p className="text-xs text-slate-500">{t.priority}{t.dueDate ? ` · due ${t.dueDate.slice(0, 10)}` : ''}{t.assigneeId ? ` · ${members.find((m: any) => m.value === t.assigneeId)?.label ?? ''}` : ''}{t.loggedMinutes ? ` · ${hm(t.loggedMinutes)}` : ''}</p>
            {(p.canManage || t.assigneeId === me.user.id) && <select aria-label={`Status of task ${t.number}`} value={t.status} onChange={(e) => move(t, e.target.value)} className="mt-1 w-full rounded border border-slate-300 text-xs">{STATUSES.map((x) => <option key={x} value={x}>{statusLabel[x]}</option>)}</select>}</article>))}</div></div>)}</div>
      {creating && <FormModal title="New task" onClose={() => setCreating(false)} onSubmit={async (v) => { await post(`/projects/${p.id}/tasks`, { title: v.title, description: v.description, priority: v.priority, assigneeId: v.assigneeId, dueDate: v.dueDate, startDate: v.startDate, parentId: v.parentId, milestoneId: v.milestoneId, repeatEvery: v.repeatEvery || undefined, estimateMinutes: v.hours ? Math.round(Number(v.hours) * 60) : undefined }); reload(); }}
        fields={[{ name: 'title', label: 'Title', required: true }, { name: 'assigneeId', label: 'Assignee', type: 'select', options: members }, { name: 'priority', label: 'Priority', type: 'select', options: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((x) => ({ value: x, label: x })) }, { name: 'startDate', label: 'Start date', type: 'date' }, { name: 'dueDate', label: 'Due date', type: 'date' }, { name: 'repeatEvery', label: 'Repeats (needs a due date)', type: 'select', options: ['DAILY', 'WEEKLY', 'MONTHLY'].map((x) => ({ value: x, label: x.toLowerCase() })) }, { name: 'milestoneId', label: 'Milestone', type: 'select', options: (milestones.data?.items ?? []).map((m: any) => ({ value: m.id, label: m.name })) }, { name: 'parentId', label: 'Subtask of', type: 'select', options: (data?.items ?? []).filter((t: any) => !t.parentId && t.status !== 'DONE').map((t: any) => ({ value: t.id, label: `#${t.number} ${t.title}` })) }, { name: 'hours', label: 'Estimate (hours)', type: 'number' }, { name: 'description', label: 'Description', type: 'textarea' }]} />}
      {open && <TaskModal id={open} projectId={p.id} canManage={p.canManage} onClose={() => { setOpen(null); reload(); }} />}
    </div>
  );
}

function TaskModal({ id, projectId, canManage, onClose }: { id: string; projectId: string; canManage: boolean; onClose: () => void }) {
  const { data: t, reload } = useList(() => api(`/projects/tasks/${id}`), [id]); const [text, setText] = useState(''); const [err, setErr] = useState('');
  return (
    <Modal title={t ? `#${t.number} ${t.title}` : 'Task'} onClose={onClose}>
      {!t ? <p>Loading…</p> : <div className="space-y-3 text-sm"><p className="text-slate-600">{t.project.code} · {statusLabel[t.status]} · {t.priority}{t.repeatEvery ? ` · repeats ${t.repeatEvery.toLowerCase()}` : ''}</p>{t.description && <p>{t.description}</p>}
        <TaskLinks task={t} projectId={projectId} canManage={canManage} reload={reload} />
        <TaskFiles taskId={id} />
        <ul className="space-y-1">{t.comments.map((c: any) => <li key={c.id}><b>{c.author}</b>: {c.body}</li>)}{!t.comments.length && <li className="text-slate-500">No comments yet.</li>}</ul>
        <div className="flex gap-1"><input aria-label="Comment" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a comment" className={inputCls} />
          <button className={btn} disabled={!text.trim()} onClick={async () => { setErr(''); try { await post(`/projects/tasks/${id}/comments`, { body: text }); setText(''); reload(); } catch (e) { setErr(errMsg(e)); } }}>Post</button></div>
        {err && <p role="alert" className="text-red-600">{err}</p>}</div>}
    </Modal>
  );
}

function TimeTab({ p }: { p: any }) {
  const [page, setPage] = useState(1);
  const { data, error } = useList(() => api(`/projects/time?${p.canManage ? 'scope=all&' : ''}projectId=${p.id}&page=${page}&pageSize=20`), [p.id, page]);
  return (
    <div className="space-y-2"><p className="text-sm text-slate-600">{p.canManage ? 'All time on this project.' : 'Your time on this project (managers see everyone).'} Log time on the <Link className="text-indigo-600" href="/projects/timesheet">timesheet</Link>.</p>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={20} onPage={setPage} empty="No time logged"
        columns={[{ header: 'Date', cell: (e: any) => e.date.slice(0, 10) }, { header: 'Person', cell: (e: any) => e.userName }, { header: 'Time', cell: (e: any) => hm(e.minutes) }, { header: 'Billable', cell: (e: any) => (e.billable ? 'Yes' : 'No') }, { header: 'Status', cell: (e: any) => e.status }, { header: 'Note', cell: (e: any) => e.note ?? '' }]} /></div>
  );
}

function Team({ p, reload }: { p: any; reload: () => void }) {
  const people = useList(() => api('/projects/people'), []); const [adding, setAdding] = useState(false); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(errMsg(e)); } };
  const free = (people.data ?? []).filter((x: any) => !p.members.some((m: any) => m.userId === x.id));
  return (
    <div className="space-y-3"><div className="flex justify-between"><h2 className="font-medium">Team</h2>{p.canManage && <button className={btn} onClick={() => setAdding(true)}>Add member</button>}</div>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <DataTable rows={p.members} columns={[{ header: 'Name', cell: (m: any) => m.fullName }, { header: 'Role', cell: (m: any) => m.role }, { header: 'Rate', cell: (m: any) => (m.ratePaise === null ? `project default (${inr(Number(p.defaultRatePaise))}/h)` : `${inr(Number(m.ratePaise))}/h`) },
        ...(p.canManage ? [{ header: 'Cost', cell: (m: any) => <button className="text-indigo-600" onClick={() => { const v = prompt(`Cost per hour for ${m.fullName} (₹)`, m.costPaise ? String(Number(m.costPaise) / 100) : ''); if (v !== null && v.trim() !== '' && Number(v) >= 0) run(() => api(`/projects/${p.id}/members/${m.userId}`, { method: 'PATCH', body: JSON.stringify({ costPaise: Math.round(Number(v) * 100) }) })); }}>{m.costPaise == null ? 'Set' : `${inr(Number(m.costPaise))}/h`}</button> }] : []),
        { header: '', cell: (m: any) => p.canManage && <span className="space-x-3"><button className="text-indigo-600" onClick={() => run(() => api(`/projects/${p.id}/members/${m.userId}`, { method: 'PATCH', body: JSON.stringify({ role: m.role === 'MANAGER' ? 'MEMBER' : 'MANAGER' }) }))}>Make {m.role === 'MANAGER' ? 'member' : 'manager'}</button><button className="text-red-600" onClick={() => run(() => api(`/projects/${p.id}/members/${m.userId}`, { method: 'DELETE' }))}>Remove</button></span> }]} />
      {adding && <FormModal title="Add member" onClose={() => setAdding(false)} onSubmit={async (v) => { await post(`/projects/${p.id}/members`, { userId: v.userId, role: v.role, ratePaise: v.rate ? Math.round(Number(v.rate) * 100) : undefined, costPaise: v.cost ? Math.round(Number(v.cost) * 100) : undefined }); reload(); }}
        fields={[{ name: 'userId', label: 'Person', type: 'select', required: true, options: free.map((x: any) => ({ value: x.id, label: `${x.fullName} (${x.email})` })) }, { name: 'role', label: 'Role', type: 'select', options: [{ value: 'MEMBER', label: 'Member' }, { value: 'MANAGER', label: 'Manager' }] }, { name: 'rate', label: 'Hourly rate override (₹, optional)', type: 'number' }, { name: 'cost', label: 'Cost per hour (₹, seen by managers only)', type: 'number' }]} />}
    </div>
  );
}

function Billing({ p }: { p: any }) {
  const { data: b, error, reload } = useList(() => api(`/projects/${p.id}/billing`), [p.id]); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!b) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-3"><div className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><p className="text-sm">Ready to invoice: <b>{hm(b.readyMinutes)}</b> in {b.readyEntries} approved billable entr{b.readyEntries === 1 ? 'y' : 'ies'} = <b>{inr(b.readyAmountPaise)}</b> (before GST)</p>
      <p className="text-xs text-slate-500">Billing locks these entries and creates a draft invoice in Books for {b.clientName ?? 'the client'}.</p>
      <button className={btn + ' mt-2'} disabled={!b.readyEntries} onClick={async () => { setErr(''); setMsg(''); try { const r = await post(`/projects/${p.id}/bill`); setMsg(`Created ${r.number}. A draft invoice will appear in Books shortly.`); reload(); } catch (e) { setErr(errMsg(e)); } }}>Bill approved time</button></div>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}{msg && <p role="status" className="text-sm text-green-700">{msg}</p>}
      <DataTable rows={b.batches} empty="Nothing billed yet" columns={[{ header: 'Batch', cell: (x: any) => x.number }, { header: 'Date', cell: (x: any) => x.createdAt.slice(0, 10) }, { header: 'Time', cell: (x: any) => hm(x.totalMinutes) }, { header: 'Amount', cell: (x: any) => inr(x.amountPaise) },
        { header: 'Books invoice', cell: (x: any) => (x.invoice ? <Link className="text-indigo-600" href={`/books/invoices/${x.invoice.id}`}>{x.invoice.number ?? 'draft'} ({x.invoice.status})</Link> : 'pending / not created') }]} /></div>
  );
}
