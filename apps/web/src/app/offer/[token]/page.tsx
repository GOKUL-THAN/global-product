'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inr } from '@/components/ui';

export default function Offer() {
  const { token } = useParams<{ token: string }>(); const [o, setO] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api(`/public/offers/${token}`, { auth: false }).then(setO).catch((e) => setErr(errMsg(e))); }, [token]);
  const respond = async (response: string) => { if (!confirm(`Confirm: ${response === 'ACCEPTED' ? 'accept' : 'decline'} this offer?`)) return; setErr(''); try { await post(`/public/offers/${token}`, { response }, false); setO({ ...o, status: response }); } catch (e) { setErr(errMsg(e)); } };
  if (!o) return <main className="p-8 text-center" role={err ? 'alert' : undefined}>{err || 'Loading…'}</main>;
  return (
    <main className="mx-auto max-w-lg space-y-3 p-6">
      <p className="text-sm text-slate-500">{o.company}</p><h1 className="text-2xl font-semibold">Offer for {o.candidate}</h1>
      <dl className="space-y-1 text-sm"><div>Position: <b>{o.designation}</b></div><div>Monthly gross: <b>{inr(Number(o.monthlyPaise))}</b></div><div>Joining date: {o.joinDate.slice(0, 10)}</div><div>Reply by: {o.expiresOn.slice(0, 10)}</div></dl>
      {o.message && <p className="whitespace-pre-wrap text-sm">{o.message}</p>}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      {o.status !== 'SENT' ? <p role="status" className="font-medium">You {o.status === 'ACCEPTED' ? 'accepted' : 'declined'} this offer.</p> : o.expired ? <p className="text-red-600">This offer has expired.</p> : <div className="flex gap-2"><button className={btn} onClick={() => respond('ACCEPTED')}>Accept</button><button className={btn2} onClick={() => respond('DECLINED')}>Decline</button></div>}
    </main>
  );
}
