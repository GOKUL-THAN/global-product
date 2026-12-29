'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inputCls, Modal, useList } from '@/components/ui';

const ACTION_LABEL: Record<string, string> = { notify: 'Notify a person', crm_task: 'Create a CRM follow-up task', desk_ticket: 'Open a Desk ticket for the contact', project_task: 'Create a project task', webhook: 'Call a webhook', email: 'Send an email', delay: 'Wait', approval: 'Ask for approval' };
const OP_LABEL: Record<string, string> = { equals: 'is', not_equals: 'is not', contains: 'contains', greater_than: 'is greater than', less_than: 'is less than', is_empty: 'is empty', is_not_empty: 'is filled in' };

interface Condition { field: string; op: string; value?: string }
interface Action { lane?: string; minutes?: number; webhookUrl?: string; when?: Condition[]; type: string; title: string; message?: string; userId?: string; projectId?: string; priority?: string; dueInDays?: number }

const when = (cs: Condition[]) => cs.map((c) => `${c.field} ${OP_LABEL[c.op]}${c.op.startsWith('is_') ? '' : ` ${c.value ?? '…'}`}`).join(' and ');

/** The flow as boxes from top to bottom; steps with their own condition show it above them. */
function Diagram({ trigger, conditions, actions }: { trigger: string; conditions: Condition[]; actions: Action[] }) {
  const box = 'w-64 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-center text-sm';
  const arrow = <span aria-hidden className="text-slate-400">↓</span>;
  return (
    <figure aria-label="Flow diagram" className="flex flex-col items-center gap-1 rounded-lg bg-slate-50 p-3">
      <div className={`${box} font-medium`}>When: {trigger}</div>
      {conditions.length > 0 && <>{arrow}<div className={`${box} border-dashed`}>Only if {when(conditions)}</div></>}
      {actions.map((a, i) => <div key={i} className="flex flex-col items-center gap-1">{arrow}
        {!!a.when?.length && <span className="text-xs text-slate-500">if {when(a.when)}, otherwise skipped</span>}
        <div className={box}><span className="block text-xs text-slate-500">{ACTION_LABEL[a.type]}</span>{a.type === 'delay' ? `${a.minutes ?? '…'} minutes` : a.title || '…'}</div></div>)}
    </figure>
  );
}

/** Creates a flow, or edits one the current user owns. */
export function FlowBuilder({ flow, onClose, onSaved }: { flow?: any; onClose: () => void; onSaved: (f: any) => void }) {
  const meta = useList(() => api('/automation/meta'), []);
  const [name, setName] = useState<string>(flow?.name ?? ''); const [trigger, setTrigger] = useState<string>(flow?.trigger ?? '');
  const [conditions, setConditions] = useState<Condition[]>(flow?.conditions ?? []); const [actions, setActions] = useState<Action[]>(flow?.actions ?? [{ type: 'notify', title: '' }]);
  const [err, setErr] = useState(''); const [every, setEvery] = useState<string>(flow?.cron ?? '1440'); const scheduled = trigger === 'schedule.interval';
  const t = meta.data?.triggers.find((x: any) => x.key === trigger);
  const fields = Object.keys(t?.fields ?? {});
  const setC = (i: number, p: Partial<Condition>) => setConditions(conditions.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const reorder = (from: number, to: number) => { const next = [...actions]; next.splice(to, 0, ...next.splice(from, 1)); setActions(next); };
  const setA = (i: number, p: Partial<Action>) => setActions(actions.map((a, j) => (j === i ? { ...a, ...p } : a)));
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const body = { name, trigger, ...(scheduled ? { cron: every } : {}), conditions: conditions.map((c) => ({ field: c.field, op: c.op, value: c.value || undefined })), actions: actions.map((a) => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== '' && v !== undefined && v !== null))) };
    try { onSaved(flow ? await api(`/automation/flows/${flow.id}`, { method: 'PATCH', body: JSON.stringify(body) }) : await post('/automation/flows', body)); }
    catch (x) { setErr(errMsg(x)); }
  }
  return (
    <Modal title={flow ? 'Edit flow' : 'New flow'} onClose={onClose}>
      {meta.error ? <p role="alert" className="text-sm text-red-600">{meta.error}</p> : !meta.data ? <p className="text-sm text-slate-500">Loading…</p> :
        <form onSubmit={save} className="space-y-3">
          <label className="block text-sm">Flow name *<input required minLength={2} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="block text-sm">When *<select required className={inputCls} value={trigger} onChange={(e) => { setTrigger(e.target.value); setConditions([]); setActions([{ type: 'notify', title: '' }]); }}>
            <option value="">Choose an event</option>{meta.data.triggers.map((x: any) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>
          {t && <>
            <details><summary className="cursor-pointer text-sm text-indigo-600">Show diagram</summary><Diagram trigger={t.label} conditions={conditions} actions={actions} /></details>
            {scheduled && <label className="block text-sm">Run every (minutes; 1440 = once a day)<input type="number" min={1} max={525600} required className={inputCls} value={every} onChange={(e) => setEvery(e.target.value)} /></label>}
            <fieldset className="space-y-2"><legend className="text-sm font-medium">Only if (all must be true)</legend>
              {conditions.map((c, i) => <div key={i} className="flex gap-1">
                <select aria-label={`Condition ${i + 1} field`} className={inputCls} value={c.field} onChange={(e) => setC(i, { field: e.target.value })}>{fields.map((f) => <option key={f}>{f}</option>)}</select>
                <select aria-label={`Condition ${i + 1} comparison`} className={inputCls} value={c.op} onChange={(e) => setC(i, { op: e.target.value })}>{meta.data.operators.map((o: string) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}</select>
                {!c.op.startsWith('is_') && <input aria-label={`Condition ${i + 1} value`} required className={inputCls} value={c.value ?? ''} onChange={(e) => setC(i, { value: e.target.value })} />}
                <button type="button" aria-label={`Remove condition ${i + 1}`} className="text-red-600" onClick={() => setConditions(conditions.filter((_, j) => j !== i))}>✕</button></div>)}
              <button type="button" className={btn2} onClick={() => setConditions([...conditions, { field: fields[0], op: 'equals', value: '' }])}>Add condition</button>
            </fieldset>
            <p className="text-xs text-slate-500">In text you can insert: {fields.map((f) => `{{${f}}}`).join(' ')}</p>
            {actions.map((a, i) => <fieldset key={i} className="space-y-2 rounded border p-2" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const from = Number(e.dataTransfer.getData('text/step')); if (e.dataTransfer.types.includes('text/step') && from !== i) { e.preventDefault(); reorder(from, i); } }}><legend className="text-xs text-slate-500">Then ({i + 1})</legend>
              <div className="flex flex-wrap items-center gap-2 text-xs"><span draggable onDragStart={(e) => e.dataTransfer.setData('text/step', String(i))} className="cursor-grab select-none" title="Drag to move">⠿ drag</span>
                <button type="button" disabled={i === 0} aria-label={`Move action ${i + 1} up`} onClick={() => reorder(i, i - 1)}>↑</button><button type="button" disabled={i === actions.length - 1} aria-label={`Move action ${i + 1} down`} onClick={() => reorder(i, i + 1)}>↓</button>
                <label>Path <select aria-label={`Action ${i + 1} path`} value={a.lane ?? ''} onChange={(e) => setA(i, { lane: e.target.value || undefined })} className="rounded border border-slate-300"><option value="">main</option>{['A', 'B', 'C'].map((l) => <option key={l} value={l}>{l} (runs in parallel)</option>)}</select></label></div>
              <select aria-label={`Action ${i + 1}`} className={inputCls} value={a.type} onChange={(e) => setA(i, { type: e.target.value, projectId: undefined, priority: undefined, userId: undefined, dueInDays: undefined, minutes: e.target.value === 'delay' ? 60 : undefined, webhookUrl: undefined, title: e.target.value === 'delay' ? 'Wait' : a.title === 'Wait' ? '' : a.title })}>{t.actions.map((x: string) => <option key={x} value={x}>{ACTION_LABEL[x]}</option>)}</select>
              {a.type === 'delay' && <label className="block text-sm">Minutes to wait (1440 = one day)<input aria-label={`Action ${i + 1} minutes`} type="number" min={1} max={43200} required className={inputCls} value={a.minutes ?? ''} onChange={(e) => setA(i, { minutes: Number(e.target.value) || undefined })} /></label>}
              {a.type === 'webhook' && <input aria-label={`Action ${i + 1} webhook URL`} type="url" placeholder="https://…" required className={inputCls} value={a.webhookUrl ?? ''} onChange={(e) => setA(i, { webhookUrl: e.target.value })} />}
              {a.type === 'email' && <select aria-label={`Action ${i + 1} recipient`} className={inputCls} value={a.userId ?? ''} onChange={(e) => setA(i, { userId: e.target.value || undefined })}><option value="">The record’s contact</option>{meta.data.users.map((u: any) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select>}
              {fields.length > 0 && <div className="space-y-1">{(a.when ?? []).map((c, k) => { const change = (p: Partial<Condition>) => setA(i, { when: a.when!.map((x, m) => (m === k ? { ...x, ...p } : x)) }); return <div key={k} className="flex gap-1">
                <select aria-label={`Action ${i + 1} only-if field`} className={inputCls} value={c.field} onChange={(e) => change({ field: e.target.value })}>{fields.map((f) => <option key={f}>{f}</option>)}</select>
                <select aria-label={`Action ${i + 1} only-if comparison`} className={inputCls} value={c.op} onChange={(e) => change({ op: e.target.value })}>{meta.data.operators.map((o: string) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}</select>
                {!c.op.startsWith('is_') && <input aria-label={`Action ${i + 1} only-if value`} required className={inputCls} value={c.value ?? ''} onChange={(e) => change({ value: e.target.value })} />}
                <button type="button" aria-label="Remove branch condition" className="text-red-600" onClick={() => setA(i, { when: a.when!.filter((_, m) => m !== k) })}>✕</button></div>; })}
                <button type="button" className="text-sm text-indigo-600" onClick={() => setA(i, { when: [...(a.when ?? []), { field: fields[0], op: 'equals', value: '' }] })}>Run this step only if…</button></div>}
              <input aria-label={`Action ${i + 1} title`} placeholder={a.type === 'notify' ? 'Notification title' : 'Subject'} required minLength={2} className={inputCls} value={a.title} onChange={(e) => setA(i, { title: e.target.value })} />
              <textarea aria-label={`Action ${i + 1} details`} placeholder="Details (optional)" className={inputCls} value={a.message ?? ''} onChange={(e) => setA(i, { message: e.target.value })} />
              {(a.type === 'notify' || a.type === 'crm_task' || a.type === 'approval') && <select aria-label={`Action ${i + 1} person`} className={inputCls} value={a.userId ?? ''} onChange={(e) => setA(i, { userId: e.target.value || undefined })}><option value="">Me</option>{meta.data.users.map((u: any) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select>}
              {a.type === 'desk_ticket' && <select aria-label={`Action ${i + 1} priority`} className={inputCls} value={a.priority ?? 'MEDIUM'} onChange={(e) => setA(i, { priority: e.target.value })}>{['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => <option key={p}>{p}</option>)}</select>}
              {a.type === 'project_task' && <select aria-label={`Action ${i + 1} project`} required className={inputCls} value={a.projectId ?? ''} onChange={(e) => setA(i, { projectId: e.target.value })}><option value="">Choose a project</option>{meta.data.projects.map((p: any) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select>}
              {(a.type === 'crm_task' || a.type === 'project_task') && <input aria-label={`Action ${i + 1} due in days`} type="number" min={0} max={365} placeholder="Due in days (optional)" className={inputCls} value={a.dueInDays ?? ''} onChange={(e) => setA(i, { dueInDays: e.target.value === '' ? undefined : Number(e.target.value) })} />}
              {actions.length > 1 && <button type="button" className="text-sm text-red-600" onClick={() => setActions(actions.filter((_, j) => j !== i))}>Remove action</button>}
            </fieldset>)}
            {actions.length < 10 && <button type="button" className={btn2} onClick={() => setActions([...actions, { type: 'notify', title: '' }])}>Add action</button>}
          </>}
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <div className="flex justify-end gap-2"><button type="button" className={btn2} onClick={onClose}>Cancel</button><button className={btn} disabled={!t}>Save flow</button></div>
        </form>}
    </Modal>
  );
}
