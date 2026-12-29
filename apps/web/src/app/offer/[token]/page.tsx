'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inr, ErrorNote } from '@/components/ui';
import { formatDay } from '@/lib/format';

export default function Offer() {
  const { token } = useParams<{ token: string }>(); const [o, setO] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api(`/public/offers/${token}`, { auth: false }).then(setO).catch((e) => setErr(errMsg(e))); }, [token]);
  const respond = async (response: string) => { if (!confirm(`Confirm: ${response === 'ACCEPTED' ? 'accept' : 'decline'} this offer?`)) return; setErr(''); try { await post(`/public/offers/${token}`, { response }, false); setO({ ...o, status: response }); } catch (e) { setErr(errMsg(e)); } };
  if (!o) return <main className="p-8 text-center" role={err ? 'alert' : undefined}>{err || 'Loading…'}</main>;
  return (
    <main className="mx-auto max-w-lg space-y-3 p-6">
      <p className="text-sm text-faint">{o.company}</p><h1 className="text-2xl font-semibold">Offer for {o.candidate}</h1>
      <dl className="space-y-1 text-sm"><div>Position: <b>{o.designation}</b></div><div>Monthly gross: <b>{inr(Number(o.monthlyPaise))}</b></div><div>Joining date: {formatDay(o.joinDate)}</div><div>Reply by: {formatDay(o.expiresOn)}</div></dl>
      {o.message && <p className="whitespace-pre-wrap text-sm">{o.message}</p>}
      <ErrorNote>{err}</ErrorNote>
      {o.status !== 'SENT' ? <p role="status" className="font-medium">You {o.status === 'ACCEPTED' ? 'accepted' : 'declined'} this offer.</p> : o.expired ? <p className="text-danger">This offer has expired.</p> : <div className="flex flex-wrap gap-2"><button className={btn} onClick={() => respond('ACCEPTED')}>Accept</button><button className={btn2} onClick={() => respond('DECLINED')}>Decline</button></div>}
    </main>
  );
}
