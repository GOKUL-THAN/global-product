'use client';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, inr, inputCls } from '@/components/ui';
import { GST_STATES } from '@/lib/gst-states';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export default function Shop() {
  const { slug } = useParams<{ slug: string }>();
  const [shop, setShop] = useState<any>(null); const [qty, setQty] = useState<Record<string, number>>({});
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [placed, setPlaced] = useState<any>(null);
  const [token, setToken] = useState(''); const [mine, setMine] = useState<any>(null); const [accountErr, setAccountErr] = useState('');
  const [resetToken, setResetToken] = useState(''); const [notice, setNotice] = useState('');
  useEffect(() => { setResetToken(new URLSearchParams(window.location.search).get('reset') ?? ''); }, []);
  const tokenKey = `gm_shopper_${slug}`;
  useEffect(() => { setToken(localStorage.getItem(tokenKey) ?? ''); }, [tokenKey]);
  useEffect(() => {
    if (!token) return setMine(null);
    api(`/public/shop/${slug}/my-orders`, { auth: false, headers: { 'x-shopper-token': token } }).then(setMine).catch(() => { localStorage.removeItem(tokenKey); setToken(''); });
  }, [slug, token, tokenKey, placed]);
  async function account(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setAccountErr('');
    const create = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'register';
    const v = Object.fromEntries(new FormData(e.currentTarget));
    try { const r = await post(`/public/shop/${slug}/${create ? 'register' : 'login'}`, v, false); localStorage.setItem(tokenKey, r.token); setToken(r.token); }
    catch (x) { setAccountErr(errMsg(x)); }
  }
  const requestId = useRef(''); // one per order, so a double click cannot order twice
  useEffect(() => { api(`/public/shop/${slug}`, { auth: false }).then(setShop).catch((e) => setErr(errMsg(e))); }, [slug]);
  const chosen = shop?.items.filter((i: any) => qty[i.id] > 0) ?? [];
  async function order(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true);
    const v = Object.fromEntries(new FormData(e.currentTarget));
    requestId.current ||= crypto.randomUUID();
    try { setPlaced(await post(`/public/shop/${slug}/orders`, { ...v, requestId: requestId.current, couponCode: v.couponCode || undefined, shopperToken: token || undefined, lines: chosen.map((i: any) => ({ listingId: i.id, quantity: qty[i.id] })) }, false)); }
    catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  if (!shop) return <main className="p-8"><p role={err ? 'alert' : undefined} className={err ? 'text-red-600' : 'text-slate-500'}>{err || 'Loading…'}</p></main>;
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4">
      <header><h1 className="text-2xl font-semibold">{shop.name}</h1><p className="text-sm text-slate-500">Sold by {shop.seller}. No payment is taken here; the shop will contact you. Never send card details or passwords.</p></header>
      {placed ? <p role="status" className="rounded bg-green-50 p-4 text-sm text-green-800">Order {placed.code} received, total {inr(placed.totalPaise)}. <a className="underline" href={`/order/${placed.token}`}>Track your order</a></p> : <>
        <ul className="grid gap-3 md:grid-cols-2">{shop.items.map((i: any) => <li key={i.id} className="space-y-1 rounded-lg bg-white p-4 ring-1 ring-slate-200">
          {i.hasImage && <img src={`${API}/public/shop/${slug}/images/${i.id}`} alt={i.title} className="h-40 w-full rounded object-cover" />}
          <h2 className="font-medium">{i.title}</h2>{i.description && <p className="text-sm text-slate-600">{i.description}</p>}
          <p className="text-sm">{inr(i.priceWithTaxPaise)} <span className="text-slate-500">incl. {i.gstRate}% GST</span></p>
          {i.rating && <details className="text-sm"><summary>{i.rating} of 5 ({i.reviewCount})</summary>{i.reviews.map((r: any, n: number) => <p key={n} className="text-slate-600"><b>{r.author}</b> · {r.rating}/5 {r.comment}</p>)}</details>}
          {!i.inStock && <p className="text-xs text-amber-700">Out of stock — you can still ask for it</p>}
          <label className="block text-sm">Quantity<input type="number" min={0} max={1000} aria-label={`Quantity of ${i.title}`} className={inputCls} value={qty[i.id] ?? 0} onChange={(e) => setQty({ ...qty, [i.id]: Math.max(0, Math.floor(Number(e.target.value))) })} /></label></li>)}</ul>
        {!shop.items.length && <p className="text-sm text-slate-500">Nothing is on sale yet.</p>}
        {chosen.length > 0 && <form onSubmit={order} className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
          <h2 className="font-medium">Your details</h2>
          <p className="text-sm">About {inr(chosen.reduce((n: number, i: any) => n + i.priceWithTaxPaise * qty[i.id], 0))} including GST{shop.shippingPaise > 0 && `, plus ${inr(shop.shippingPaise)} shipping${shop.freeShippingAbovePaise ? ` (free from ${inr(shop.freeShippingAbovePaise)} before GST)` : ''}`}</p>
          <label className="block text-sm">Discount code (optional)<input name="couponCode" maxLength={30} className={inputCls} /></label>
          <label className="block text-sm">Full name<input name="customerName" required minLength={2} className={inputCls} /></label>
          <label className="block text-sm">Email<input name="email" type="email" required className={inputCls} /></label>
          <label className="block text-sm">Phone<input name="phone" type="tel" required minLength={7} className={inputCls} /></label>
          <label className="block text-sm">Delivery address<textarea name="address" required minLength={10} rows={3} className={inputCls} /></label>
          <label className="block text-sm">State<select name="stateCode" required className={inputCls}><option value="">Choose</option>{GST_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <button disabled={busy} className={btn + ' w-full py-2'}>{busy ? 'Sending…' : 'Place order'}</button></form>}
      </>}
      {notice && <p role="status" className="text-sm text-slate-700">{notice}</p>}
      {resetToken && <form className="space-y-2 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200" onSubmit={async (e) => { e.preventDefault(); setAccountErr(''); const password = String(new FormData(e.currentTarget).get('password')); try { await post(`/public/shop/${slug}/reset`, { token: resetToken, password }, false); setResetToken(''); window.history.replaceState(null, '', `/shop/${slug}`); setNotice('Password changed. Sign in with the new one.'); } catch (x) { setAccountErr(errMsg(x)); } }}>
        <label className="block">New password<input name="password" type="password" required minLength={8} className={inputCls} /></label>
        {accountErr && <p role="alert" className="text-red-600">{accountErr}</p>}<button className={btn}>Set new password</button></form>}
      <section className="rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200">
        {mine ? <div className="space-y-2">
          <div className="flex items-center justify-between"><h2 className="font-medium">Your orders ({mine.email})</h2><button type="button" className="text-indigo-600" onClick={() => { localStorage.removeItem(tokenKey); setToken(''); }}>Sign out</button></div>
          <button type="button" className="text-red-600" onClick={async () => { if (!confirm('Delete your shop account? Your past orders stay with the shop.')) return; setAccountErr(''); try { await api(`/public/shop/${slug}/delete-account`, { method: 'POST', auth: false, headers: { 'x-shopper-token': token } }); localStorage.removeItem(tokenKey); setToken(''); } catch (x) { setAccountErr(errMsg(x)); } }}>Delete my account</button>
          {accountErr && <p role="alert" className="text-red-600">{accountErr}</p>}
          <ul>{mine.orders.map((o: any) => <li key={o.code}><a className="text-indigo-600" href={`/order/${o.token}`}>{o.code}</a> · {inr(o.totalPaise)} · {o.progress}</li>)}</ul>
          {!mine.orders.length && <p className="text-slate-500">No orders yet. Orders you place while signed in appear here.</p>}
        </div> : <details><summary className="cursor-pointer font-medium">Sign in or create a shop account</summary>
          <form onSubmit={account} className="mt-2 space-y-2">
            <label className="block">Account email<input name="email" type="email" required className={inputCls} /></label>
            <label className="block">Account password<input name="password" type="password" required minLength={8} className={inputCls} /></label>
            {accountErr && <p role="alert" className="text-red-600">{accountErr}</p>}
            <div className="flex gap-2"><button className={btn} value="login">Sign in</button><button className={btn} value="register">Create account</button>
              <button type="button" className="text-indigo-600" onClick={async (e) => { const email = String(new FormData(e.currentTarget.form!).get('email') ?? ''); if (!email) return setAccountErr('Enter your email first'); setAccountErr(''); try { await post(`/public/shop/${slug}/forgot`, { email }, false); setNotice('If that account exists, a reset link is on its way.'); } catch (x) { setAccountErr(errMsg(x)); } }}>Forgot password?</button></div>
          </form></details>}
      </section>
    </main>
  );
}
