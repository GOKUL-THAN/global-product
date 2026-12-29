'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, inputCls, ErrorNote } from '@/components/ui';

export default function CreatorPublicForm() {
  const { token } = useParams<{ token: string }>();
  const [form, setForm] = useState<any>(null); const [values, setValues] = useState<Record<string, any>>({}); const [err, setErr] = useState(''); const [done, setDone] = useState(false);
  useEffect(() => { api(`/public/creator/${token}`, { auth: false }).then(setForm).catch((e) => setErr(errMsg(e))); }, [token]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const data = Object.fromEntries(form.fields.filter((f: any) => values[f.key] !== undefined && values[f.key] !== '').map((f: any) => [f.key, f.type === 'number' ? Number(values[f.key]) : values[f.key]]));
    try { await post(`/public/creator/${token}`, { data }, false); setDone(true); } catch (x) { setErr(errMsg(x)); }
  }
  if (done) return <p role="status" className="p-10 text-center">Thank you. Your response was received.</p>;
  if (!form) return <p role={err ? 'alert' : undefined} className="p-10 text-center text-muted">{err || 'Loading…'}</p>;
  return (
    <main className="mx-auto max-w-md p-8"><form onSubmit={submit} className="space-y-3">
      <h1 className="text-2xl font-semibold">{form.name}</h1>
      {form.fields.map((f: any) => <label key={f.key} className="block text-sm">{f.label}{f.required && ' *'}
        {f.type === 'checkbox' ? <input type="checkbox" className="ms-2" required={f.required} checked={!!values[f.key]} onChange={(e) => setValues({ ...values, [f.key]: e.target.checked })} />
          : f.type === 'select' ? <select required={f.required} className={inputCls} value={values[f.key] ?? ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}><option value="">Choose…</option>{f.options.map((o: string) => <option key={o}>{o}</option>)}</select>
          : f.type === 'longtext' ? <textarea required={f.required} rows={4} className={inputCls} value={values[f.key] ?? ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
          : <input required={f.required} type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : 'text'} step="any" className={inputCls} value={values[f.key] ?? ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />}
      </label>)}
      <ErrorNote>{err}</ErrorNote>
      <button className={btn}>Send</button>
    </form></main>
  );
}
