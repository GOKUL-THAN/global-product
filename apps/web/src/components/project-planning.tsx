'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, FormModal, inputCls, useList } from '@/components/ui';
import { statusLabel } from '@/lib/proj';

const DAY = 86400e3;

/** Milestones and a simple timeline of the tasks that have dates. */
export function PlanTab({ p }: { p: any }) {
  const ms = useList<any>(() => api(`/projects/${p.id}/milestones`), [p.id]);
  const tasks = useList<any>(() => api(`/projects/${p.id}/tasks`), [p.id]);
  const [adding, setAdding] = useState(false); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); ms.reload(); } catch (e) { setErr(errMsg(e)); } };
  const dated = (tasks.data?.items ?? []).filter((t: any) => t.dueDate || t.startDate).map((t: any) => {
    const start = Date.parse(t.startDate ?? t.dueDate), end = Date.parse(t.dueDate ?? t.startDate) + DAY;
    return { ...t, start, end };
  }).sort((a: any, b: any) => a.start - b.start);
  const min = Math.min(...dated.map((t: any) => t.start)), span = Math.max(DAY, Math.max(...dated.map((t: any) => t.end)) - min);
  return (
    <div className="space-y-6">
      <section className="space-y-2"><div className="flex justify-between"><h2 className="font-medium">Milestones</h2>{p.canManage && <button className={btn} onClick={() => setAdding(true)}>New milestone</button>}</div>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <ul className="space-y-1 text-sm">{(ms.data?.items ?? []).map((m: any) => <li key={m.id} className="flex flex-wrap justify-between gap-2 rounded bg-white p-2 ring-1 ring-slate-200">
          <span><b>{m.name}</b>{m.dueDate ? ` · due ${m.dueDate.slice(0, 10)}` : ''} · {m.doneTasks}/{m.totalTasks} tasks done · {m.status === 'COMPLETED' ? 'Completed' : 'Open'}</span>
          {p.canManage && <span className="space-x-3"><button className="text-indigo-600" onClick={() => run(() => api(`/projects/milestones/${m.id}`, { method: 'PATCH', body: JSON.stringify({ status: m.status === 'OPEN' ? 'COMPLETED' : 'OPEN' }) }))}>{m.status === 'OPEN' ? 'Complete' : 'Reopen'}</button>
            <button className="text-red-600" onClick={() => confirm('Delete this milestone? Its tasks are kept.') && run(() => api(`/projects/milestones/${m.id}`, { method: 'DELETE' }))}>Delete</button></span>}</li>)}
          {ms.data && !ms.data.items.length && <li className="text-slate-500">No milestones yet.</li>}</ul></section>
      <section className="space-y-2"><h2 className="font-medium">Timeline</h2>
        {!dated.length ? <p className="text-sm text-slate-500">Give tasks a start or due date to see them here.</p> : <div className="space-y-1 rounded-lg bg-white p-3 ring-1 ring-slate-200">
          {dated.map((t: any) => <div key={t.id} className="flex items-center gap-2 text-xs">
            <span className="w-40 shrink-0 truncate" title={t.title}>#{t.number} {t.title}</span>
            <div className="relative h-4 flex-1 rounded bg-slate-100"><div role="img" aria-label={`${t.title}: ${new Date(t.start).toISOString().slice(0, 10)} to ${new Date(t.end - DAY).toISOString().slice(0, 10)}, ${statusLabel[t.status as keyof typeof statusLabel]}`}
              title={`${new Date(t.start).toISOString().slice(0, 10)} → ${new Date(t.end - DAY).toISOString().slice(0, 10)}`} className={`absolute top-0 h-4 rounded ${t.status === 'DONE' ? 'bg-green-500' : t.dependencies?.length ? 'bg-amber-500' : 'bg-indigo-500'}`} style={{ left: `${((t.start - min) / span) * 100}%`, width: `${Math.max(1, ((t.end - t.start) / span) * 100)}%` }} /></div></div>)}
          <p className="text-xs text-slate-500">Blue: planned · amber: depends on other tasks · green: done</p></div>}</section>
      {adding && <FormModal title="New milestone" onClose={() => setAdding(false)} onSubmit={async (v) => { await post(`/projects/${p.id}/milestones`, v); ms.reload(); }} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'dueDate', label: 'Due date', type: 'date' }]} />}
    </div>
  );
}

export function TaskLinks({ task, projectId, canManage, reload }: { task: any; projectId: string; canManage: boolean; reload: () => void }) {
  const all = useList<any>(() => api(`/projects/${projectId}/tasks`), [projectId]); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(errMsg(e)); } };
  const options = (all.data?.items ?? []).filter((t: any) => t.id !== task.id && !task.dependsOn.some((d: any) => d.id === t.id));
  return (
    <div className="space-y-2">
      {!!task.subtasks.length && <div><h3 className="font-medium">Subtasks</h3><ul>{task.subtasks.map((s: any) => <li key={s.id}>#{s.number} {s.title} · {statusLabel[s.status as keyof typeof statusLabel]}</li>)}</ul></div>}
      <div><h3 className="font-medium">Waits for</h3><ul>{task.dependsOn.map((d: any) => <li key={d.id} className="flex justify-between"><span>#{d.number} {d.title} · {statusLabel[d.status as keyof typeof statusLabel]}</span>{canManage && <button className="text-red-600" onClick={() => run(() => api(`/projects/tasks/${task.id}/dependencies/${d.id}`, { method: 'DELETE' }))}>Remove</button>}</li>)}{!task.dependsOn.length && <li className="text-slate-500">Nothing</li>}</ul>
        {canManage && <select aria-label="Add dependency" className={inputCls} value="" onChange={(e) => e.target.value && run(() => post(`/projects/tasks/${task.id}/dependencies`, { dependsOnId: e.target.value }))}><option value="">Add a task this one waits for…</option>{options.map((t: any) => <option key={t.id} value={t.id}>#{t.number} {t.title}</option>)}</select>}</div>
      {err && <p role="alert" className="text-red-600">{err}</p>}
    </div>
  );
}

export function TimerBar({ projects, onStopped }: { projects: any[]; onStopped: () => void }) {
  const { data, reload } = useList<any>(() => api('/projects/timer'), []); const [projectId, setProjectId] = useState(''); const [note, setNote] = useState(''); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(errMsg(e)); } };
  const t = data?.timer;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white p-3 text-sm ring-1 ring-slate-200">
      {t ? <><span>Timer running on <b>{t.project?.name}</b> since {new Date(t.startedAt).toLocaleTimeString()}{t.note ? ` — ${t.note}` : ''}</span>
        <button className={btn} onClick={() => run(async () => { await post('/projects/timer/stop'); onStopped(); })}>Stop and save</button>
        <button className={btn2} onClick={() => confirm('Discard the running timer?') && run(() => api('/projects/timer', { method: 'DELETE' }))}>Discard</button></>
        : <><select aria-label="Timer project" className={inputCls + ' max-w-[16rem]'} value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">Choose a project…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} – {p.name}</option>)}</select>
          <input aria-label="Timer note" placeholder="What are you working on?" className={inputCls + ' max-w-xs'} value={note} onChange={(e) => setNote(e.target.value)} />
          <button className={btn2} disabled={!projectId} onClick={() => run(async () => { await post('/projects/timer/start', { projectId, note: note || undefined }); setNote(''); })}>Start timer</button></>}
      {err && <span role="alert" className="text-red-600">{err}</span>}
    </div>
  );
}
