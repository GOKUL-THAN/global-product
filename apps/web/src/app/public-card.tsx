'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { post } from '@/lib/api';
import { btn, errMsg, inputCls } from '@/components/ui';

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <main className="grid min-h-screen place-items-center p-4"><div className="w-full max-w-sm space-y-4 rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200"><h1 className="text-xl font-semibold">{title}</h1>{children}</div></main>;
}
export const BackToLogin = () => <p className="text-center text-sm"><Link className="text-indigo-600" href="/login">Back to sign in</Link></p>;

/** Generic public form posting to an auth endpoint. `needsToken` reads ?token= from the URL. */
export function PublicForm(p: { title: string; endpoint: string; needsToken?: boolean; submit: string; done: string; intro?: string; fields: { name: string; label: string; type?: string; min?: number; required?: boolean; confirm?: boolean }[] }) {
  return <Suspense><Inner {...p} /></Suspense>;
}
function Inner({ title, endpoint, needsToken, submit, done, intro, fields }: Parameters<typeof PublicForm>[0]) {
  const token = useSearchParams().get('token') ?? '';
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('');
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (f.confirmPassword !== undefined) { if (f.confirmPassword !== f.password) return setErr('Passwords do not match'); delete f.confirmPassword; }
    for (const k of Object.keys(f)) if (f[k] === '') delete f[k];
    setBusy(true);
    try { const r = await post(endpoint, needsToken ? { ...f, token } : f, false); setMsg(r?.message ?? done); setOk(true); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  if (needsToken && !token) return <Card title={title}><p role="alert" className="text-sm text-red-600">This link is missing its token. Please use the link from your email.</p><BackToLogin /></Card>;
  return (
    <Card title={title}>
      {ok ? <p role="status" className="text-sm text-green-700">{msg}</p> : <form onSubmit={onSubmit} className="space-y-3">
        {intro && <p className="text-sm text-slate-600">{intro}</p>}
        {fields.map((f) => <label key={f.name} className="block text-sm">{f.label}<input name={f.name} type={f.type ?? 'text'} required={f.required ?? true} minLength={f.min} className={inputCls} /></label>)}
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <button disabled={busy} className={btn + ' w-full py-2'}>{busy ? 'Please wait…' : submit}</button></form>}
      <BackToLogin />
    </Card>
  );
}
