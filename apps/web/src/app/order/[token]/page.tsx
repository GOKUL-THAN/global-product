'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn2, errMsg, inr, inputCls } from '@/components/ui';

const LABEL: Record<string, string> = { RECEIVED: 'Received — waiting for the shop', ACCEPTED: 'Accepted', PARTLY_SHIPPED: 'Partly shipped', SHIPPED: 'Shipped', DECLINED: 'Declined', CANCELLED: 'Cancelled' };

export default function Track() {
  const { token } = useParams<{ token: string }>(); const [o, setO] = useState<any>(null); const [err, setErr] = useState('');
  const load = () => api(`/public/orders/${token}`, { auth: false }).then(setO).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [token]);
  return (
    <main className="mx-auto max-w-md space-y-3 p-6">
      {!o ? <p role={err ? 'alert' : undefined} className={err ? 'text-red-600' : 'text-slate-500'}>{err || 'Loading…'}</p> : <>
        <h1 className="text-xl font-semibold">Order {o.code}</h1><p className="text-sm text-slate-500">{o.shop}</p>
        <p role="status" className="rounded bg-slate-100 p-3 text-sm">{LABEL[o.progress]}</p>
        <ul className="text-sm">{o.lines.map((l: any) => <li key={l.title}>{l.quantity} × {l.title}</li>)}</ul>
        <p className="font-medium">{inr(o.totalPaise)} incl. GST{o.shippingPaise > 0 && ` and ${inr(o.shippingPaise)} shipping`}{o.discountPaise > 0 && `, after ${inr(o.discountPaise)} discount`}</p>
        {o.returnStatus && <p className="text-sm">Return {o.returnStatus.toLowerCase()}</p>}
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        {['SHIPPED', 'PARTLY_SHIPPED'].includes(o.progress) && o.lines.filter((l: any) => !o.reviewed.includes(l.listingId)).map((l: any) => <form key={l.listingId} className="space-y-2" onSubmit={async (e) => { e.preventDefault(); setErr(''); const f = new FormData(e.currentTarget); try { await post(`/public/orders/${token}/reviews`, { listingId: l.listingId, rating: Number(f.get('rating')), comment: String(f.get('comment')) }, false); load(); } catch (x) { setErr(errMsg(x)); } }}>
          <label className="block text-sm">Rate {l.title}<select name="rating" required defaultValue="5" className={inputCls}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} of 5</option>)}</select></label>
          <label className="block text-sm">Your review of {l.title} (optional)<textarea name="comment" maxLength={1000} rows={2} className={inputCls} /></label><button className={btn2}>Send review</button></form>)}
        {o.reviewed.length > 0 && <p className="text-sm text-slate-500">Thank you. The shop will check your review before showing it.</p>}
        {!o.returnStatus && ['SHIPPED', 'PARTLY_SHIPPED'].includes(o.progress) && <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); setErr(''); const reason = new FormData(e.currentTarget).get('reason'); try { await post(`/public/orders/${token}/return`, { reason }, false); load(); } catch (x) { setErr(errMsg(x)); } }}>
          <label className="block text-sm">Ask to return this order<textarea name="reason" required minLength={5} maxLength={500} rows={3} className={inputCls} placeholder="What is wrong?" /></label><button className={btn2}>Request return</button></form>}</>}
    </main>
  );
}
