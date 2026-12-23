'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, Modal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

const TYPES = ['text', 'email', 'phone', 'textarea', 'number', 'date', 'select', 'checkbox'];
const LEAD_FIELDS = ['fullName', 'firstName', 'lastName', 'email', 'phone', 'company'];
interface Row { label: string; type: string; required: boolean; options: string; leadField: string }
const blank = (p: Partial<Row> = {}): Row => ({ label: '', type: 'text', required: false, options: '', leadField: '', ...p });
/** Field keys are derived from labels and kept unique. */
const keys = (rows: Row[]) => rows.reduce<string[]>((out, r, i) => {
  let k = r.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 36) || `field_${i + 1}`;
  while (out.includes(k)) k += '_2';
  return [...out, k];
}, []);

function Builder({ onClose }: { onClose: () => void }) {
  const canLead = useMe().permissions.includes('crm.write');
  const [name, setName] = useState(''); const [description, setDescription] = useState(''); const [createLead, setCreateLead] = useState(false); const [err, setErr] = useState('');
  const [rows, setRows] = useState<Row[]>([blank({ label: 'Name', required: true, leadField: 'fullName' }), blank({ label: 'Email', type: 'email', required: true, leadField: 'email' })]);
  const set = (i: number, p: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const k = keys(rows);
    try {
      const f = await post('/forms', { name, description: description || undefined, createLead, fields: rows.map((r, i) => ({ key: k[i], label: r.label, type: r.type, required: r.required, ...(r.type === 'select' ? { options: r.options.split(',').map((s) => s.trim()).filter(Boolean) } : {}), ...(createLead && r.leadField ? { leadField: r.leadField } : {}) })) });
      location.assign(`/forms/${f.id}`);
    } catch (x) { setErr(errMsg(x)); }
  }
  return (
    <Modal title="New form" onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <label className="block text-sm">Form name *<input required className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block text-sm">Description<textarea className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        {canLead && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={createLead} onChange={(e) => setCreateLead(e.target.checked)} />Create a CRM lead from each submission</label>}
        {rows.map((r, i) => <fieldset key={i} className="space-y-2 rounded border p-2"><legend className="text-xs text-slate-500">Field {i + 1}</legend>
          <input aria-label={`Field ${i + 1} label`} placeholder="Label" required className={inputCls} value={r.label} onChange={(e) => set(i, { label: e.target.value })} />
          <div className="flex gap-2"><select aria-label={`Field ${i + 1} type`} className={inputCls} value={r.type} onChange={(e) => set(i, { type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
            {createLead && <select aria-label={`Field ${i + 1} lead mapping`} className={inputCls} value={r.leadField} onChange={(e) => set(i, { leadField: e.target.value })}><option value="">Not mapped</option>{LEAD_FIELDS.map((t) => <option key={t}>{t}</option>)}</select>}</div>
          {r.type === 'select' && <input aria-label={`Field ${i + 1} options`} placeholder="Options, comma separated" className={inputCls} value={r.options} onChange={(e) => set(i, { options: e.target.value })} />}
          <div className="flex justify-between text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={r.required} onChange={(e) => set(i, { required: e.target.checked })} />Required</label>{rows.length > 1 && <button type="button" className="text-red-600" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button>}</div>
        </fieldset>)}
        <button type="button" className={btn2} onClick={() => setRows([...rows, blank()])}>Add field</button>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-end gap-2"><button type="button" className={btn2} onClick={onClose}>Cancel</button><button className={btn}>Create form</button></div>
      </form>
    </Modal>
  );
}

export default function Forms() {
  const canWrite = useMe().permissions.includes('forms.write'); const [creating, setCreating] = useState(false);
  const list = useList(() => api('/forms'), []);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Forms</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New form</button>}</div>
      <DataTable rows={list.data} error={list.error} loading empty="No forms yet" columns={[
        { header: 'Name', cell: (f: any) => (canWrite ? <Link className="text-indigo-600" href={`/forms/${f.id}`}>{f.name}</Link> : f.name) }, { header: 'Status', cell: (f: any) => f.status }, { header: 'Creates leads', cell: (f: any) => (f.createLead ? 'Yes' : 'No') }, { header: 'Submissions', cell: (f: any) => f._count.submissions }]} />
      {creating && <Builder onClose={() => setCreating(false)} />}
    </div>
  );
}
