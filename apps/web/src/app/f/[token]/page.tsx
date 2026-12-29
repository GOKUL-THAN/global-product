'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, inputCls } from '@/components/ui';

export default function PublicFormPage() {
  const { token } = useParams<{ token: string }>();
  const [form, setForm] = useState<any>(null); const [err, setErr] = useState(''); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/public/forms/${token}`, { auth: false }).then(setForm).catch((e) => setErr(errMsg(e))); }, [token]);
  const [values, setValues] = useState<Record<string, string>>({}); const [page, setPage] = useState(0); const [names, setNames] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => setValues((s) => ({ ...s, [k]: v }));
  const visible = (form?.fields ?? []).filter((f: any) => !f.showIf || (values[f.showIf.key] ?? '') === f.showIf.equals);
  const pages: number[] = [...new Set<number>(visible.map((f: any) => f.page ?? 1))].sort((a, b) => a - b);
  const last = page >= pages.length - 1;
  async function attach(key: string, file?: File) {
    if (!file) return set(key, '');
    setErr(''); setBusy(true);
    try { const fd = new FormData(); fd.set('file', file); const r = await api(`/public/forms/${token}/files`, { method: 'POST', body: fd, auth: false }); set(key, r.ref); setNames((n) => ({ ...n, [key]: r.name })); }
    catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  async function solve(challenge: string, bits: number) {
    const bytes = new TextEncoder();
    for (let n = 0; ; n++) {
      const h = new DataView(await crypto.subtle.digest('SHA-256', bytes.encode(`${challenge}:${n}`)));
      if (h.getUint32(0) >>> (32 - bits) === 0) return String(n);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (!last) return setPage(page + 1);
    setBusy(true);
    const data = Object.fromEntries(visible.map((f: any) => [f.key, f.type === 'checkbox' ? (values[f.key] ?? 'false') : (values[f.key] ?? '').trim()]));
    try { await post(`/public/forms/${token}`, { data, ...(form.challenge ? { challenge: form.challenge, solution: await solve(form.challenge, form.challengeBits) } : {}) }, false); setDone(true); }
    catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  return (
    <main className="grid min-h-screen place-items-center p-4"><div className="w-full max-w-md space-y-4 rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
      {!form ? <p role={err ? 'alert' : undefined} className={err ? 'text-red-600' : 'text-slate-500'}>{err || 'Loading…'}</p> : <>
        <h1 className="text-xl font-semibold">{form.name}</h1>
        <p className="text-xs text-slate-500">From {form.from}. Do not enter passwords or card details.</p>
        {form.description && <p className="text-sm text-slate-600">{form.description}</p>}
        {done ? <p role="status" className="text-sm text-green-700">Thank you — your response was received.</p> : <form onSubmit={submit} className="space-y-3">
          {pages.length > 1 && <p className="text-xs text-slate-500">Page {page + 1} of {pages.length}</p>}
          {visible.filter((f: any) => (f.page ?? 1) === pages[page]).map((f: any) => f.type === 'checkbox'
            ? <label key={f.key} className="flex items-center gap-2 text-sm"><input type="checkbox" required={f.required} checked={values[f.key] === 'true'} onChange={(e) => set(f.key, String(e.target.checked))} />{f.label}</label>
            : f.type === 'file'
              ? <label key={f.key} className="block text-sm">{f.label}{f.required && ' *'}<input type="file" accept=".pdf,.png,.jpg,.jpeg" required={f.required && !values[f.key]} className="block w-full text-sm" onChange={(e) => attach(f.key, e.target.files?.[0])} />{values[f.key] && <span className="text-xs text-green-700">Attached {names[f.key]}</span>}</label>
              : <label key={f.key} className="block text-sm">{f.label}{f.required && ' *'}
                {f.type === 'textarea' ? <textarea required={f.required} rows={4} maxLength={5000} className={inputCls} value={values[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
                  : f.type === 'select' ? <select required={f.required} className={inputCls} value={values[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)}><option value="">—</option>{f.options.map((o: string) => <option key={o}>{o}</option>)}</select>
                  : <input type={f.type === 'phone' ? 'tel' : f.type} step={f.type === 'number' ? 'any' : undefined} required={f.required} maxLength={500} className={inputCls} value={values[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />}</label>)}
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <div className="flex gap-2">{page > 0 && <button type="button" className={btn + ' py-2'} onClick={() => setPage(page - 1)}>Back</button>}<button disabled={busy} className={btn + ' w-full py-2'}>{busy ? 'Please wait…' : last ? 'Submit' : 'Next'}</button></div></form>}
      </>}
    </div></main>
  );
}
