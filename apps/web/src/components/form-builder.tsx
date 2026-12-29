'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inputCls, Modal, ErrorNote } from '@/components/ui';
import { useMe } from '@/lib/me';

const TYPES = ['text', 'email', 'phone', 'textarea', 'number', 'date', 'select', 'checkbox', 'file'];
const LEAD_FIELDS = ['fullName', 'firstName', 'lastName', 'email', 'phone', 'company'];
interface Row { key?: string; label: string; type: string; required: boolean; options: string; leadField: string; page: string; showKey: string; showEquals: string }
const blank = (p: Partial<Row> = {}): Row => ({ label: '', type: 'text', required: false, options: '', leadField: '', page: '1', showKey: '', showEquals: '', ...p });
/** Field keys are derived from labels and kept unique; a saved field keeps its key so old answers stay attached. */
const keys = (rows: Row[]) => rows.reduce<string[]>((out, r, i) => {
  let k = r.key ?? (r.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 36) || `field_${i + 1}`);
  while (out.includes(k)) k += '_2';
  return [...out, k];
}, []);

export function FormBuilder({ form, onClose, onSaved }: { form?: any; onClose: () => void; onSaved: (f: any) => void }) {
  const canLead = useMe().permissions.includes('crm.write');
  const [name, setName] = useState(form?.name ?? ''); const [description, setDescription] = useState(form?.description ?? ''); const [createLead, setCreateLead] = useState(!!form?.createLead); const [captcha, setCaptcha] = useState(!!form?.captcha); const [err, setErr] = useState('');
  const [rows, setRows] = useState<Row[]>(form ? form.fields.map((f: any) => blank({ key: f.key, label: f.label, type: f.type, required: !!f.required, options: (f.options ?? []).join(', '), leadField: f.leadField ?? '', page: String(f.page ?? 1), showKey: f.showIf?.key ?? '', showEquals: f.showIf?.equals ?? '' })) : [blank({ label: 'Name', required: true, leadField: 'fullName' }), blank({ label: 'Email', type: 'email', required: true, leadField: 'email' })]);
  const set = (i: number, p: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const k = keys(rows);
    try {
      const body = { name, description: description || undefined, createLead, captcha, fields: rows.map((r, i) => ({ key: k[i], label: r.label, type: r.type, required: r.required, page: Number(r.page) || 1, ...(r.showKey && r.showEquals ? { showIf: { key: r.showKey, equals: r.showEquals } } : {}), ...(r.type === 'select' ? { options: r.options.split(',').map((s) => s.trim()).filter(Boolean) } : {}), ...(createLead && r.leadField ? { leadField: r.leadField } : {}) })) };
      onSaved(form ? await api(`/forms/${form.id}`, { method: 'PATCH', body: JSON.stringify(body) }) : await post('/forms', body));
    } catch (x) { setErr(errMsg(x)); }
  }
  return (
    <Modal title={form ? 'Edit form' : 'New form'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <label className="block text-sm">Form name *<input required className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block text-sm">Description<textarea className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        {canLead && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={createLead} onChange={(e) => setCreateLead(e.target.checked)} />Create a CRM lead from each submission</label>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={captcha} onChange={(e) => setCaptcha(e.target.checked)} />Spam protection (the visitor’s browser solves a small puzzle)</label>
        {rows.map((r, i) => <fieldset key={i} className="space-y-2 rounded border p-2"><legend className="text-xs text-faint">Field {i + 1}</legend>
          <input aria-label={`Field ${i + 1} label`} placeholder="Label" required className={inputCls} value={r.label} onChange={(e) => set(i, { label: e.target.value })} />
          <div className="flex flex-wrap gap-2 sm:flex-nowrap"><select aria-label={`Field ${i + 1} type`} className={inputCls} value={r.type} onChange={(e) => set(i, { type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
            {createLead && <select aria-label={`Field ${i + 1} lead mapping`} className={inputCls} value={r.leadField} onChange={(e) => set(i, { leadField: e.target.value })}><option value="">Not mapped</option>{LEAD_FIELDS.map((t) => <option key={t}>{t}</option>)}</select>}</div>
          {r.type === 'select' && <input aria-label={`Field ${i + 1} options`} placeholder="Options, comma separated" className={inputCls} value={r.options} onChange={(e) => set(i, { options: e.target.value })} />}
          <div className="flex flex-wrap gap-2 sm:flex-nowrap"><input aria-label={`Field ${i + 1} page`} type="number" min={1} max={10} title="Page number" className={inputCls + ' !w-20'} value={r.page} onChange={(e) => set(i, { page: e.target.value })} />
            {i > 0 && <select aria-label={`Field ${i + 1} shown when`} className={inputCls} value={r.showKey} onChange={(e) => set(i, { showKey: e.target.value })}><option value="">Always shown</option>{rows.slice(0, i).map((x, j) => <option key={j} value={keys(rows)[j]}>Only if “{x.label}” is…</option>)}</select>}
            {r.showKey && <input aria-label={`Field ${i + 1} shown when value`} placeholder="value (true for a ticked box)" className={inputCls} value={r.showEquals} onChange={(e) => set(i, { showEquals: e.target.value })} />}</div>
          <div className="flex justify-between text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={r.required} onChange={(e) => set(i, { required: e.target.checked })} />Required</label>{rows.length > 1 && <button type="button" className="text-danger" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button>}</div>
        </fieldset>)}
        <button type="button" className={btn2} onClick={() => setRows([...rows, blank()])}>Add field</button>
        <ErrorNote>{err}</ErrorNote>
        <div className="flex justify-end gap-2"><button type="button" className={btn2} onClick={onClose}>Cancel</button><button className={btn}>{form ? 'Save form' : 'Create form'}</button></div>
      </form>
    </Modal>
  );
}
