'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inputCls, Modal, useList } from '@/components/ui';

const ACTION_LABEL: Record<string, string> = { notify: 'Notify a person', crm_task: 'Create a CRM follow-up task', desk_ticket: 'Open a Desk ticket for the contact', project_task: 'Create a project task' };
const OP_LABEL: Record<string, string> = { equals: 'is', not_equals: 'is not', contains: 'contains', greater_than: 'is greater than', less_than: 'is less than', is_empty: 'is empty', is_not_empty: 'is filled in' };

interface Condition { field: string; op: string; value?: string }
interface Action { type: string; title: string; message?: string; userId?: string; projectId?: string; priority?: string; dueInDays?: number }

/** Creates a flow, or edits one the current user owns. */
export function FlowBuilder({ flow, onClose, onSaved }: { flow?: any; onClose: () => void; onSaved: (f: any) => void }) {
  const meta = useList(() => api('/automation/meta'), []);
  const [name, setName] = useState<string>(flow?.name ?? ''); const [trigger, setTrigger] = useState<string>(flow?.trigger ?? '');
  const [conditions, setConditions] = useState<Condition[]>(flow?.conditions ?? []); const [actions, setActions] = useState<Action[]>(flow?.actions ?? [{ type: 'notify', title: '' }]);
  const [err, setErr] = useState('');
  const t = meta.data?.triggers.find((x: any) => x.key === trigger);
  const fields = Object.keys(t?.fields ?? {});
  const setC = (i: number, p: Partial<Condition>) => setConditions(conditions.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const setA = (i: number, p: Partial<Action>) => setActions(actions.map((a, j) => (j === i ? { ...a, ...p } : a)));
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const body = { name, trigger, conditions: conditions.map((c) => ({ field: c.field, op: c.op, value: c.value || undefined })), actions: actions.map((a) => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== '' && v !== undefined && v !== null))) };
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
            <fieldset className="space-y-2"><legend className="text-sm font-medium">Only if (all must be true)</legend>
              {conditions.map((c, i) => <div key={i} className="flex gap-1">
                <select aria-label={`Condition ${i + 1} field`} className={inputCls} value={c.field} onChange={(e) => setC(i, { field: e.target.value })}>{fields.map((f) => <option key={f}>{f}</option>)}</select>
                <select aria-label={`Condition ${i + 1} comparison`} className={inputCls} value={c.op} onChange={(e) => setC(i, { op: e.target.value })}>{meta.data.operators.map((o: string) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}</select>
                {!c.op.startsWith('is_') && <input aria-label={`Condition ${i + 1} value`} required className={inputCls} value={c.value ?? ''} onChange={(e) => setC(i, { value: e.target.value })} />}
                <button type="button" aria-label={`Remove condition ${i + 1}`} className="text-red-600" onClick={() => setConditions(conditions.filter((_, j) => j !== i))}>✕</button></div>)}
              <button type="button" className={btn2} onClick={() => setConditions([...conditions, { field: fields[0], op: 'equals', value: '' }])}>Add condition</button>
            </fieldset>
            <p className="text-xs text-slate-500">In text you can insert: {fields.map((f) => `{{${f}}}`).join(' ')}</p>
            {actions.map((a, i) => <fieldset key={i} className="space-y-2 rounded border p-2"><legend className="text-xs text-slate-500">Then ({i + 1})</legend>
              <select aria-label={`Action ${i + 1}`} className={inputCls} value={a.type} onChange={(e) => setA(i, { type: e.target.value, projectId: undefined, priority: undefined, userId: undefined, dueInDays: undefined })}>{t.actions.map((x: string) => <option key={x} value={x}>{ACTION_LABEL[x]}</option>)}</select>
              <input aria-label={`Action ${i + 1} title`} placeholder={a.type === 'notify' ? 'Notification title' : 'Subject'} required minLength={2} className={inputCls} value={a.title} onChange={(e) => setA(i, { title: e.target.value })} />
              <textarea aria-label={`Action ${i + 1} details`} placeholder="Details (optional)" className={inputCls} value={a.message ?? ''} onChange={(e) => setA(i, { message: e.target.value })} />
              {(a.type === 'notify' || a.type === 'crm_task') && <select aria-label={`Action ${i + 1} person`} className={inputCls} value={a.userId ?? ''} onChange={(e) => setA(i, { userId: e.target.value || undefined })}><option value="">Me</option>{meta.data.users.map((u: any) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select>}
              {a.type === 'desk_ticket' && <select aria-label={`Action ${i + 1} priority`} className={inputCls} value={a.priority ?? 'MEDIUM'} onChange={(e) => setA(i, { priority: e.target.value })}>{['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => <option key={p}>{p}</option>)}</select>}
              {a.type === 'project_task' && <select aria-label={`Action ${i + 1} project`} required className={inputCls} value={a.projectId ?? ''} onChange={(e) => setA(i, { projectId: e.target.value })}><option value="">Choose a project</option>{meta.data.projects.map((p: any) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select>}
              {(a.type === 'crm_task' || a.type === 'project_task') && <input aria-label={`Action ${i + 1} due in days`} type="number" min={0} max={365} placeholder="Due in days (optional)" className={inputCls} value={a.dueInDays ?? ''} onChange={(e) => setA(i, { dueInDays: e.target.value === '' ? undefined : Number(e.target.value) })} />}
              {actions.length > 1 && <button type="button" className="text-sm text-red-600" onClick={() => setActions(actions.filter((_, j) => j !== i))}>Remove action</button>}
            </fieldset>)}
            {actions.length < 5 && <button type="button" className={btn2} onClick={() => setActions([...actions, { type: 'notify', title: '' }])}>Add action</button>}
          </>}
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <div className="flex justify-end gap-2"><button type="button" className={btn2} onClick={onClose}>Cancel</button><button className={btn} disabled={!t}>Save flow</button></div>
        </form>}
    </Modal>
  );
}
