'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, inputCls } from '@/components/ui';

export default function PublicFormPage() {
  const { token } = useParams<{ token: string }>();
  const [form, setForm] = useState<any>(null); const [err, setErr] = useState(''); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/public/forms/${token}`, { auth: false }).then(setForm).catch((e) => setErr(errMsg(e))); }, [token]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true);
    const fd = new FormData(e.currentTarget);
    const data = Object.fromEntries(form.fields.map((f: any) => [f.key, f.type === 'checkbox' ? String(fd.has(f.key)) : String(fd.get(f.key) ?? '').trim()]));
    try { await post(`/public/forms/${token}`, { data }, false); setDone(true); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  return (
    <main className="grid min-h-screen place-items-center p-4"><div className="w-full max-w-md space-y-4 rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
      {!form ? <p role={err ? 'alert' : undefined} className={err ? 'text-red-600' : 'text-slate-500'}>{err || 'Loading…'}</p> : <>
        <h1 className="text-xl font-semibold">{form.name}</h1>
        <p className="text-xs text-slate-500">From {form.from}. Do not enter passwords or card details.</p>
        {form.description && <p className="text-sm text-slate-600">{form.description}</p>}
        {done ? <p role="status" className="text-sm text-green-700">Thank you — your response was received.</p> : <form onSubmit={submit} className="space-y-3">
          {form.fields.map((f: any) => f.type === 'checkbox'
            ? <label key={f.key} className="flex items-center gap-2 text-sm"><input type="checkbox" name={f.key} required={f.required} />{f.label}</label>
            : <label key={f.key} className="block text-sm">{f.label}{f.required && ' *'}
              {f.type === 'textarea' ? <textarea name={f.key} required={f.required} rows={4} maxLength={5000} className={inputCls} />
                : f.type === 'select' ? <select name={f.key} required={f.required} className={inputCls}><option value="">—</option>{f.options.map((o: string) => <option key={o}>{o}</option>)}</select>
                : <input name={f.key} type={f.type === 'phone' ? 'tel' : f.type} step={f.type === 'number' ? 'any' : undefined} required={f.required} maxLength={500} className={inputCls} />}</label>)}
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <button disabled={busy} className={btn + ' w-full py-2'}>{busy ? 'Sending…' : 'Submit'}</button></form>}
      </>}
    </div></main>
  );
}
