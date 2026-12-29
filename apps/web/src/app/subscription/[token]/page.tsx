'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn2, errMsg, inr } from '@/components/ui';

export default function Portal() {
  const { token } = useParams<{ token: string }>(); const [s, setS] = useState<any>(null); const [err, setErr] = useState('');
  const load = () => api(`/public/subscriptions/${token}`, { auth: false }).then(setS).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [token]);
  if (!s) return <main className="p-8"><p role={err ? 'alert' : undefined} className={err ? 'text-red-600' : 'text-slate-500'}>{err || 'Loading…'}</p></main>;
  return (
    <main className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-xl font-semibold">Your subscription with {s.seller}</h1>
      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200">
        <dt>Plan</dt><dd>{s.plan} × {s.quantity}</dd><dt>Price before GST</dt><dd>{inr(s.ratePaise * s.quantity)} {s.interval.toLowerCase()}</dd><dt>Status</dt><dd>{s.status}</dd><dt>Next billing</dt><dd>{s.nextBillingDate?.slice(0, 10) ?? '—'}</dd></dl>
      <h2 className="font-medium">Invoices</h2>
      <ul className="rounded-lg bg-white text-sm ring-1 ring-slate-200">{s.invoices.map((i: any) => <li key={i.number} className="flex justify-between border-b p-3 last:border-0"><span>{i.number} · {i.issueDate.slice(0, 10)} · due {i.dueDate.slice(0, 10)}</span><span>{inr(i.totalPaise)} · {i.status}</span></li>)}{!s.invoices.length && <li className="p-3 text-slate-500">No invoices yet</li>}</ul>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      {s.cancelRequested ? <p role="status" className="text-sm">Your cancellation request has been sent to {s.seller}.</p>
        : s.status !== 'CANCELLED' && <button className={btn2} onClick={async () => { if (!confirm('Ask to cancel this subscription?')) return; try { await post(`/public/subscriptions/${token}/cancel-request`, {}, false); load(); } catch (e) { setErr(errMsg(e)); } }}>Request cancellation</button>}
    </main>
  );
}
