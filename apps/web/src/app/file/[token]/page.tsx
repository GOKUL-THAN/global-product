'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { btn, errMsg } from '@/components/ui';

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export default function PublicFilePage() {
  const { token } = useParams<{ token: string }>();
  const [f, setF] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api(`/public/files/${token}`, { auth: false }).then(setF).catch((e) => setErr(errMsg(e))); }, [token]);
  return (
    <main className="grid min-h-screen place-items-center p-4"><div className="w-full max-w-md space-y-3 rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
      {!f ? <p role={err ? 'alert' : undefined} className={err ? 'text-red-600' : 'text-slate-500'}>{err || 'Loading…'}</p> : <>
        <p className="text-sm text-slate-500">{f.from} shared a file</p><h1 className="break-all text-xl font-semibold">{f.name}</h1>
        <p className="text-sm text-slate-600">{(f.sizeBytes / 1024).toFixed(1)} KB · link expires {new Date(f.expiresAt).toLocaleDateString()}</p>
        <p className="text-xs text-slate-500">Files are not virus-scanned. Only open files from people you trust.</p>
        <a className={btn + ' inline-block'} href={`${BASE}/public/files/${encodeURIComponent(token)}/download`}>Download</a></>}
    </div></main>
  );
}
