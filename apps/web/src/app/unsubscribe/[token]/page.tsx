'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg } from '@/components/ui';

export default function Unsubscribe() {
  const { token } = useParams<{ token: string }>(); const [c, setC] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api(`/public/unsubscribe/${token}`, { auth: false }).then(setC).catch((e) => setErr(errMsg(e))); }, [token]);
  return (
    <main className="mx-auto max-w-md space-y-3 p-6">
      <h1 className="text-xl font-semibold">Email preferences</h1>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {!c ? !err && <p className="text-sm text-faint">Loading…</p> : c.unsubscribed ? <p role="status" className="text-sm">{c.email} will not receive further marketing email.</p>
        : <><p className="text-sm">Stop marketing email to {c.email}?</p><button className={btn} onClick={async () => { try { setC(await post(`/public/unsubscribe/${token}`, {}, false)); } catch (e) { setErr(errMsg(e)); } }}>Unsubscribe</button></>}
    </main>
  );
}
