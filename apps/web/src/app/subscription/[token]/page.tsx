'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn2, errMsg, inr, ErrorNote } from '@/components/ui';
import { formatDay } from '@/lib/format';

export default function Portal() {
  const { token } = useParams<{ token: string }>(); const [s, setS] = useState<any>(null); const [err, setErr] = useState('');
  const load = () => api(`/public/subscriptions/${token}`, { auth: false }).then(setS).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [token]);
  if (!s) return <main className="p-8"><p role={err ? 'alert' : undefined} className={err ? 'text-danger' : 'text-faint'}>{err || 'Loading…'}</p></main>;
  return (
    <main className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-xl font-semibold">Your subscription with {s.seller}</h1>
      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-surface p-4 text-sm ring-1 ring-line">
        <dt>Plan</dt><dd>{s.plan} × {s.quantity}</dd><dt>Price before GST</dt><dd>{inr(s.ratePaise * s.quantity)} {s.interval.toLowerCase()}</dd><dt>Status</dt><dd>{s.status}</dd><dt>Next billing</dt><dd>{s.nextBillingDate ? formatDay(s.nextBillingDate) : '—'}</dd></dl>
      <h2 className="font-medium">Invoices</h2>
      <ul className="rounded-lg bg-surface text-sm ring-1 ring-line">{s.invoices.map((i: any) => <li key={i.number} className="flex flex-wrap justify-between gap-2 border-b p-3 last:border-0"><span>{i.number} · {formatDay(i.issueDate)} · due {formatDay(i.dueDate)}</span><span>{inr(i.totalPaise)} · {i.status}</span></li>)}{!s.invoices.length && <li className="p-3 text-faint">No invoices yet</li>}</ul>
      <ErrorNote>{err}</ErrorNote>
      {s.cancelRequested ? <p role="status" className="text-sm">Your cancellation request has been sent to {s.seller}.</p>
        : s.status !== 'CANCELLED' && <button className={btn2} onClick={async () => { if (!confirm('Ask to cancel this subscription?')) return; try { await post(`/public/subscriptions/${token}/cancel-request`, {}, false); load(); } catch (e) { setErr(errMsg(e)); } }}>Request cancellation</button>}
    </main>
  );
}
