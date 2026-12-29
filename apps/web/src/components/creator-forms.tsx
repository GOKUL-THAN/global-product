'use client';
import { useState } from 'react';
import { btn, btn2, errMsg, inputCls, Modal } from '@/components/ui';
import { upload } from '@/lib/api';

const TYPES = [['text', 'Text'], ['longtext', 'Long text'], ['number', 'Number'], ['date', 'Date'], ['checkbox', 'Checkbox'], ['select', 'Choice'], ['email', 'Email'], ['link', 'Link to a table'], ['formula', 'Formula'], ['file', 'File']];
export const keyOf = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 40);

function useSubmit(run: () => Promise<unknown>, close: () => void) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  return { err, busy, submit: async (e: React.FormEvent) => { e.preventDefault(); setErr(''); setBusy(true); try { await run(); close(); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); } } };
}
const Footer = ({ err, busy, onClose }: { err: string; busy: boolean; onClose: () => void }) => <>
  {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
  <div className="flex justify-end gap-2"><button type="button" className={btn2} onClick={onClose}>Cancel</button><button className={btn} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div></>;

export function TableForm({ table, tables, onSave, onClose }: { table?: any; tables: any[]; onSave: (body: unknown) => Promise<unknown>; onClose: () => void }) {
  const [name, setName] = useState(table?.name ?? '');
  const [fields, setFields] = useState<any[]>(table?.fields ?? [{ label: 'Name', type: 'text', required: true }]);
  const set = (i: number, patch: object) => setFields(fields.map((f, n) => (n === i ? { ...f, ...patch } : f)));
  const s = useSubmit(() => onSave({ name, fields: fields.map((f) => ({
    key: f.key ?? keyOf(f.label), label: f.label, type: f.type, required: !!f.required, managersOnly: !!f.managersOnly, readOnly: !!f.readOnly,
    ...(f.type === 'select' ? { options: (Array.isArray(f.options) ? f.options : String(f.options ?? '').split(',')).map((o: string) => o.trim()).filter(Boolean) } : {}),
    ...(f.type === 'link' ? { tableId: f.tableId } : {}), ...(f.type === 'formula' ? { formula: f.formula } : {}),
  })) }), onClose);
  return (
    <Modal title={table ? 'Edit table' : 'New table'} onClose={onClose}>
      <form onSubmit={s.submit} className="space-y-3">
        <label className="block text-sm">Table name<input required className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {fields.map((f, i) => <fieldset key={i} className="space-y-2 rounded border border-slate-200 p-2">
          <legend className="px-1 text-xs text-slate-500">Field {i + 1}{f.key ? ` · ${f.key}` : f.label ? ` · ${keyOf(f.label)}` : ''}</legend>
          <div className="flex gap-2"><input required aria-label={`Field ${i + 1} name`} className={inputCls} value={f.label} onChange={(e) => set(i, { label: e.target.value })} />
            <select aria-label={`Field ${i + 1} type`} className={inputCls} disabled={!!f.key} value={f.type} onChange={(e) => set(i, { type: e.target.value })}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          {f.type === 'select' && <input required aria-label={`Field ${i + 1} choices`} placeholder="Choices, separated by commas" className={inputCls} value={String(f.options ?? '')} onChange={(e) => set(i, { options: e.target.value })} />}
          {f.type === 'link' && <select required aria-label={`Field ${i + 1} linked table`} className={inputCls} disabled={!!f.key} value={f.tableId ?? ''} onChange={(e) => set(i, { tableId: e.target.value })}><option value="">Choose a table</option>{tables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
          {f.type === 'formula' && <input required aria-label={`Field ${i + 1} formula`} placeholder="Number field keys with + - * /, e.g. qty * price" className={inputCls} value={f.formula ?? ''} onChange={(e) => set(i, { formula: e.target.value })} />}
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            {f.type === 'formula' ? <span /> : <label className="flex items-center gap-1"><input type="checkbox" checked={!!f.required} onChange={(e) => set(i, { required: e.target.checked })} />Required</label>}
            <label className="flex items-center gap-1"><input type="checkbox" checked={!!f.managersOnly} onChange={(e) => set(i, { managersOnly: e.target.checked })} />Hidden from non-managers</label>
            {f.type !== 'formula' && <label className="flex items-center gap-1"><input type="checkbox" checked={!!f.readOnly} onChange={(e) => set(i, { readOnly: e.target.checked })} />Read-only</label>}
            {fields.length > 1 && <button type="button" className="text-red-600" onClick={() => setFields(fields.filter((_, n) => n !== i))}>Remove field</button>}</div>
        </fieldset>)}
        <button type="button" className={btn2} onClick={() => setFields([...fields, { label: '', type: 'text' }])}>Add field</button>
        <Footer err={s.err} busy={s.busy} onClose={onClose} />
      </form>
    </Modal>
  );
}

export function RecordForm({ fields, links, record, onSave, onClose, tableId }: { tableId?: string; fields: any[]; links: Record<string, { id: string; title: string }[]>; record?: any; onSave: (data: Record<string, unknown>) => Promise<unknown>; onClose: () => void }) {
  const editable = fields.filter((f) => f.type !== 'formula');
  const [v, setV] = useState<Record<string, any>>(record?.data ?? {});
  const s = useSubmit(() => onSave(Object.fromEntries(editable.flatMap((f) => {
    const x = v[f.key];
    return x === undefined || x === null || x === '' ? [] : [[f.key, f.type === 'number' ? Number(x) : x]];
  }))), onClose);
  return (
    <Modal title={record ? 'Edit record' : 'New record'} onClose={onClose}>
      <form onSubmit={s.submit} className="space-y-3">
        {editable.map((f) => { const p = { required: f.required, 'aria-label': f.label, className: inputCls, value: v[f.key] ?? '', onChange: (e: React.ChangeEvent<any>) => setV({ ...v, [f.key]: e.target.value }) };
          return <label key={f.key} className="block text-sm">{f.label}{f.required && ' *'}
            {f.type === 'checkbox' ? <input type="checkbox" aria-label={f.label} className="ml-2" required={f.required} checked={!!v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.checked })} />
              : f.type === 'file' ? <><input type="file" aria-label={f.label} className="mt-1 block text-sm" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; const fd = new FormData(); fd.set('file', file); try { const r = await upload(`/creator/tables/${tableId}/files/${f.key}`, fd); setV((old: any) => ({ ...old, [f.key]: r.id })); } catch (x) { alert(errMsg(x)); } }} />{v[f.key] && <span className="text-xs text-slate-500">A file is attached</span>}</>
              : f.type === 'longtext' ? <textarea rows={3} {...p} />
              : f.type === 'select' || f.type === 'link' ? <select {...p}><option value="">—</option>{f.type === 'select' ? f.options.map((o: string) => <option key={o}>{o}</option>) : links[f.key]?.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select>
              : <input type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : 'text'} step={f.type === 'number' ? 'any' : undefined} {...p} />}
          </label>; })}
        <Footer err={s.err} busy={s.busy} onClose={onClose} />
      </form>
    </Modal>
  );
}

export function SharingForm({ app, onSave, onClose }: { app: any; onSave: (body: unknown) => Promise<unknown>; onClose: () => void }) {
  const [orgAccess, setOrg] = useState(app.orgAccess);
  const [levels, setLevels] = useState<Record<string, string>>(Object.fromEntries(app.members.map((m: any) => [m.userId, m.level])));
  const s = useSubmit(() => onSave({ orgAccess, members: Object.entries(levels).filter(([, l]) => l).map(([userId, level]) => ({ userId, level })) }), onClose);
  return (
    <Modal title="Share app" onClose={onClose}>
      <form onSubmit={s.submit} className="space-y-3">
        <label className="block text-sm">Everyone with Creator<select aria-label="Everyone with Creator" className={inputCls} value={orgAccess} onChange={(e) => setOrg(e.target.value)}><option value="NONE">No access</option><option value="VIEW">Can view</option><option value="EDIT">Can add and edit records</option></select></label>
        <ul className="max-h-60 space-y-1 overflow-y-auto">{app.users.filter((u: any) => u.id !== app.ownerId).map((u: any) => <li key={u.id} className="flex items-center justify-between gap-2 text-sm"><span>{u.fullName}</span>
          <select aria-label={`Access for ${u.fullName}`} className="rounded border border-slate-300 px-2 py-1" value={levels[u.id] ?? ''} onChange={(e) => setLevels({ ...levels, [u.id]: e.target.value })}><option value="">—</option><option value="VIEW">View</option><option value="EDIT">Edit</option><option value="MANAGE">Manage</option></select></li>)}</ul>
        <p className="text-xs text-slate-500">People also need the Creator product assigned by an administrator.</p>
        <Footer err={s.err} busy={s.busy} onClose={onClose} />
      </form>
    </Modal>
  );
}
