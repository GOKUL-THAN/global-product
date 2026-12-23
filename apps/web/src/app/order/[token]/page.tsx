'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errMsg, inr } from '@/components/ui';

const LABEL: Record<string, string> = { RECEIVED: 'Received — waiting for the shop', ACCEPTED: 'Accepted', PARTLY_SHIPPED: 'Partly shipped', SHIPPED: 'Shipped', DECLINED: 'Declined', CANCELLED: 'Cancelled' };

export default function Track() {
  const { token } = useParams<{ token: string }>(); const [o, setO] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api(`/public/orders/${token}`, { auth: false }).then(setO).catch((e) => setErr(errMsg(e))); }, [token]);
  return (
    <main className="mx-auto max-w-md space-y-3 p-6">
      {!o ? <p role={err ? 'alert' : undefined} className={err ? 'text-red-600' : 'text-slate-500'}>{err || 'Loading…'}</p> : <>
        <h1 className="text-xl font-semibold">Order {o.code}</h1><p className="text-sm text-slate-500">{o.shop}</p>
        <p role="status" className="rounded bg-slate-100 p-3 text-sm">{LABEL[o.progress]}</p>
        <ul className="text-sm">{o.lines.map((l: any) => <li key={l.title}>{l.quantity} × {l.title}</li>)}</ul>
        <p className="font-medium">{inr(o.totalPaise)} incl. GST</p></>}
    </main>
  );
}
