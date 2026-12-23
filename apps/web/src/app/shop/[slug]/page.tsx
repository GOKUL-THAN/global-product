'use client';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, inr, inputCls } from '@/components/ui';
import { GST_STATES } from '@/lib/gst-states';

export default function Shop() {
  const { slug } = useParams<{ slug: string }>();
  const [shop, setShop] = useState<any>(null); const [qty, setQty] = useState<Record<string, number>>({});
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [placed, setPlaced] = useState<any>(null);
  const requestId = useRef(''); // one per order, so a double click cannot order twice
  useEffect(() => { api(`/public/shop/${slug}`, { auth: false }).then(setShop).catch((e) => setErr(errMsg(e))); }, [slug]);
  const chosen = shop?.items.filter((i: any) => qty[i.id] > 0) ?? [];
  async function order(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true);
    const v = Object.fromEntries(new FormData(e.currentTarget));
    requestId.current ||= crypto.randomUUID();
    try { setPlaced(await post(`/public/shop/${slug}/orders`, { ...v, requestId: requestId.current, lines: chosen.map((i: any) => ({ listingId: i.id, quantity: qty[i.id] })) }, false)); }
    catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  if (!shop) return <main className="p-8"><p role={err ? 'alert' : undefined} className={err ? 'text-red-600' : 'text-slate-500'}>{err || 'Loading…'}</p></main>;
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4">
      <header><h1 className="text-2xl font-semibold">{shop.name}</h1><p className="text-sm text-slate-500">Sold by {shop.seller}. No payment is taken here; the shop will contact you. Never send card details or passwords.</p></header>
      {placed ? <p role="status" className="rounded bg-green-50 p-4 text-sm text-green-800">Order {placed.code} received, total {inr(placed.totalPaise)}. <a className="underline" href={`/order/${placed.token}`}>Track your order</a></p> : <>
        <ul className="grid gap-3 md:grid-cols-2">{shop.items.map((i: any) => <li key={i.id} className="space-y-1 rounded-lg bg-white p-4 ring-1 ring-slate-200">
          <h2 className="font-medium">{i.title}</h2>{i.description && <p className="text-sm text-slate-600">{i.description}</p>}
          <p className="text-sm">{inr(i.priceWithTaxPaise)} <span className="text-slate-500">incl. {i.gstRate}% GST</span></p>
          {!i.inStock && <p className="text-xs text-amber-700">Out of stock — you can still ask for it</p>}
          <label className="block text-sm">Quantity<input type="number" min={0} max={1000} aria-label={`Quantity of ${i.title}`} className={inputCls} value={qty[i.id] ?? 0} onChange={(e) => setQty({ ...qty, [i.id]: Math.max(0, Math.floor(Number(e.target.value))) })} /></label></li>)}</ul>
        {!shop.items.length && <p className="text-sm text-slate-500">Nothing is on sale yet.</p>}
        {chosen.length > 0 && <form onSubmit={order} className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
          <h2 className="font-medium">Your details</h2>
          <p className="text-sm">About {inr(chosen.reduce((n: number, i: any) => n + i.priceWithTaxPaise * qty[i.id], 0))} including GST</p>
          <label className="block text-sm">Full name<input name="customerName" required minLength={2} className={inputCls} /></label>
          <label className="block text-sm">Email<input name="email" type="email" required className={inputCls} /></label>
          <label className="block text-sm">Phone<input name="phone" type="tel" required minLength={7} className={inputCls} /></label>
          <label className="block text-sm">Delivery address<textarea name="address" required minLength={10} rows={3} className={inputCls} /></label>
          <label className="block text-sm">State<select name="stateCode" required className={inputCls}><option value="">Choose</option>{GST_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <button disabled={busy} className={btn + ' w-full py-2'}>{busy ? 'Sending…' : 'Place order'}</button></form>}
      </>}
    </main>
  );
}
