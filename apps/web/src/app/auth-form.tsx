'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ApiError, post, session } from '@/lib/api';

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const r = useRouter();
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [mfa, setMfa] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true);
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (!f.mfaCode) delete f.mfaCode;
    try { session.set(await post(`/auth/${mode}`, f, false)); r.push('/dashboard'); }
    catch (x) {
      if (x instanceof ApiError && x.body?.mfaRequired) { setMfa(true); setErr('Enter your authenticator code'); }
      else setErr(x instanceof Error ? x.message : 'Something went wrong');
    } finally { setBusy(false); }
  }
  const input = 'w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';
  return (
    <main className="min-h-screen grid place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <h1 className="text-xl font-semibold">{mode === 'login' ? 'Sign in to GMT Business Suite' : 'Create your organization'}</h1>
        {mode === 'register' && <>
          <label className="block text-sm">Full name<input name="fullName" required minLength={2} className={input} /></label>
          <label className="block text-sm">Organization name<input name="organizationName" required minLength={2} className={input} /></label></>}
        <label className="block text-sm">Email<input name="email" type="email" required className={input} /></label>
        <label className="block text-sm">Password<input name="password" type="password" required minLength={mode === 'register' ? 10 : 1} className={input} />
          {mode === 'register' && <span className="text-xs text-slate-500">10+ characters with upper, lower case and a digit</span>}</label>
        {mode === 'login' && <p className="text-right text-sm"><Link className="text-indigo-600" href="/forgot-password">Forgot password?</Link></p>}
        {mfa && <label className="block text-sm">Authenticator code<input name="mfaCode" inputMode="numeric" maxLength={6} className={input} /></label>}
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <button disabled={busy} className="w-full rounded-md bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        <p className="text-center text-sm text-slate-600">{mode === 'login' ? <>New here? <Link className="text-indigo-600" href="/register">Create an organization</Link></> : <>Have an account? <Link className="text-indigo-600" href="/login">Sign in</Link></>}</p>
      </form>
    </main>
  );
}
