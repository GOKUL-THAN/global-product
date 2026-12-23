'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn2, errMsg, useList } from '@/components/ui';

export function FileLinks({ fileId }: { fileId: string }) {
  const { data, reload } = useList<any>(() => api(`/workdrive/files/${fileId}/links`), [fileId]); const [url, setUrl] = useState(''); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-2 text-sm"><h3 className="font-semibold">Public links</h3>
      <p className="text-slate-500">Anyone with a link can download this file until it expires.</p>
      <button className={btn2} onClick={() => run(async () => setUrl((await post(`/workdrive/files/${fileId}/links`, { days: 7 })).url))}>Create a 7-day link</button>
      {url && <p className="rounded bg-amber-50 p-2">Copy it now — it is shown once: <code className="select-all break-all">{url}</code></p>}
      <ul>{(data?.items ?? []).map((l: any) => <li key={l.id} className="flex justify-between"><span>Expires {new Date(l.expiresAt).toLocaleDateString()}</span><button className="text-red-600" onClick={() => run(async () => { await api(`/workdrive/links/${l.id}`, { method: 'DELETE' }); setUrl(''); })}>Remove</button></li>)}</ul>
      {err && <p role="alert" className="text-red-600">{err}</p>}
    </div>
  );
}
