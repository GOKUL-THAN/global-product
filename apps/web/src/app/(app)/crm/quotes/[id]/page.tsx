'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api, post, ApiError } from '@/lib/api';
import { btn, btn2, errMsg, inr, inputCls, useList, Badge, card, ErrorNote, Loading } from '@/components/ui';
import { QuoteEditor } from '@/components/quote-editor';
import { useMe } from '@/lib/me';

export default function QuoteView() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const canWrite = useMe().permissions.includes('crm.write');
  const { data: q, error, reload } = useList<any>(() => api(`/crm/quotes/${id}`), [id]);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [editing, setEditing] = useState(false); const [note, setNote] = useState(''); const [link, setLink] = useState('');
  async function run(fn: () => Promise<string | void>) { setErr(''); setMsg(''); try { const m = await fn(); if (m) setMsg(m); reload(); } catch (e) { setErr(e instanceof ApiError ? e.message : errMsg(e)); } }
  if (error) return <ErrorNote>{error}</ErrorNote>; if (!q) return <Loading />;
  const money = (p: number) => (q.currency === 'INR' ? inr(p) : new Intl.NumberFormat('en-IN', { style: 'currency', currency: q.currency }).format(p / 100));
  if (editing) return <div className="max-w-4xl space-y-4"><h1 className="text-2xl font-semibold">Edit {q.number}</h1>
    <QuoteEditor quoteId={id} deals={[{ id: q.dealId, name: q.dealName }]} onSaved={() => { setEditing(false); reload(); }}
      initial={{ currency: q.currency, dealId: q.dealId, title: q.title, validUntil: q.validUntil, stateCode: q.stateCode ?? '', notes: q.notes ?? '', lines: q.lines.map((l: any) => ({ description: l.description, hsn: l.hsn ?? '', quantity: String(l.quantity), rate: String(l.ratePaise / 100), gstRate: String(l.gstRate) })) }} />
    <button className={btn2} onClick={() => setEditing(false)}>Cancel</button></div>;
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="min-w-0 break-words text-2xl font-semibold">{q.number} · {q.title}</h1><div className="flex flex-wrap items-center gap-2"><button type="button" className={`no-print ${btn2}`} onClick={() => window.print()}>Print / PDF</button><span data-testid="quote-status"><Badge tone={q.expired ? 'warn' : q.status === 'ACCEPTED' ? 'success' : q.status === 'REJECTED' ? 'danger' : q.status === 'SENT' ? 'accent' : 'neutral'}>{q.expired ? 'SENT (expired)' : q.status}</Badge></span></div></div>
      <p className="text-sm text-muted">Deal: <Link className="text-accent-text" href={`/crm/quotes?dealId=${q.dealId}`}>{q.dealName}</Link> · Valid until {q.validUntil}{q.currency !== 'INR' && ` · ${q.currency} at ₹${Number(q.fxRate)}`}{q.decisionNote && <> · Note: {q.decisionNote}</>}</p>
      <ErrorNote>{err}</ErrorNote>{msg && <p role="status" className="text-success">{msg}</p>}
      <div className="overflow-x-auto"><table className="w-full min-w-[32rem] text-sm"><thead><tr className="border-b text-left text-faint"><th>Description</th><th>HSN</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">GST</th><th className="text-right">Amount</th></tr></thead>
        <tbody>{q.lines.map((l: any) => <tr key={l.id} className="border-b border-line"><td className="py-1">{l.description}</td><td>{l.hsn}</td><td className="text-right">{l.quantity}</td><td className="text-right">{money(l.ratePaise)}</td><td className="text-right">{l.gstRate}%</td><td className="text-right">{money(l.taxablePaise)}</td></tr>)}</tbody></table></div>
      <dl className="ml-auto w-64 space-y-1 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{money(q.subtotalPaise)}</dd></div>
        {q.intraState ? <><div className="flex justify-between"><dt>CGST</dt><dd>{money(q.cgstPaise)}</dd></div><div className="flex justify-between"><dt>SGST</dt><dd>{money(q.sgstPaise)}</dd></div></> : <div className="flex justify-between"><dt>IGST</dt><dd>{money(q.igstPaise)}</dd></div>}
        <div className="flex justify-between border-t pt-1 font-semibold"><dt>Total</dt><dd data-testid="quote-total">{money(q.totalPaise)}</dd></div></dl>
      {link && <p className="no-print rounded bg-warn-soft p-2 text-sm">Send this link to your customer (shown once; a new link replaces it): <code className="select-all break-all">{link}</code></p>}
      {q.status === 'ACCEPTED' && <p data-testid="invoice-state" className="text-sm">{q.invoiceId ? <>A draft invoice with these lines was created in Books. <Link className="text-accent-text" href="/books/invoices">Open Books → Invoices</Link></> : 'The Books invoice is being prepared…'}</p>}
      {q.status === 'ACCEPTED' && canWrite && <SalesOrder quote={q} />}
      {q.notes && <p className="text-sm text-muted">{q.notes}</p>}
      {canWrite && <div className="flex flex-wrap items-end gap-2">
        {q.status === 'DRAFT' && <><button className={btn2} onClick={() => setEditing(true)}>Edit</button><button className={btn} onClick={() => run(async () => { await post(`/crm/quotes/${id}/send`); return 'Marked as sent. (No email is sent — SMTP is not configured.)'; })}>Mark as sent</button>
          <button className={btn2} onClick={() => { if (confirm(`Delete ${q.number}?`)) run(async () => { await api(`/crm/quotes/${id}`, { method: 'DELETE' }); router.push('/crm/quotes'); }); }}>Delete</button></>}
        {q.status === 'SENT' && <><label className="text-sm">Decision note<input aria-label="Decision note" className={`${inputCls} block`} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button className={btn} onClick={() => run(async () => { await post(`/crm/quotes/${id}/accept`, { note: note || undefined }); return 'Accepted — the deal is now won.'; })}>Accept</button>
          <button className={btn2} onClick={() => run(async () => { await post(`/crm/quotes/${id}/reject`, { note }); return 'Rejected.'; })}>Reject</button></>}
        {q.status === 'SENT' && !q.expired && <button className={btn2} onClick={() => run(async () => { const r = await post(`/crm/quotes/${id}/share`); setLink(r.url); })}>Get customer link</button>}
        {q.latest && ['SENT', 'REJECTED', 'SUPERSEDED'].includes(q.status) && <button className={btn2} onClick={() => run(async () => { const c = await post(`/crm/quotes/${id}/revise`); router.push(`/crm/quotes/${c.id}`); })}>Revise</button>}
        <button className={btn2} onClick={() => run(async () => { const c = await post(`/crm/quotes/${id}/duplicate`); router.push(`/crm/quotes/${c.id}`); })}>Duplicate</button></div>}
    </div>
  );
}

/** Maps each quote line to a stock product and raises the sales order. */
function SalesOrder({ quote }: { quote: any }) {
  const me = useMe();
  const [open, setOpen] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const opts = useList<any>(async () => (open ? api('/crm/order-options') : null), [open]);
  if (!me.permissions.includes('inventory.write')) return null;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('');
    const f = new FormData(e.currentTarget);
    try { const r = await post(`/crm/quotes/${quote.id}/sales-order`, { warehouseId: f.get('warehouseId'), lines: quote.lines.map((l: any) => ({ quoteLineId: l.id, productId: f.get(l.id) })) }); setMsg(`Sales order ${r.number} created.`); setOpen(false); } catch (x) { setErr(errMsg(x)); }
  }
  return (
    <div className="no-print space-y-2">
      {msg ? <p role="status" className="text-sm text-success">{msg}</p> : <button className={btn2} onClick={() => setOpen(!open)}>Create sales order</button>}
      {open && opts.data && <form onSubmit={submit} className={`${card} space-y-2 p-4`}>
        <label className="block text-sm">Warehouse<select name="warehouseId" required className={inputCls}>{opts.data.warehouses.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
        {quote.lines.map((l: any) => <label key={l.id} className="block text-sm">Product for “{l.description}”<select name={l.id} required className={inputCls}><option value="">Choose…</option>{opts.data.products.map((p: any) => <option key={p.id} value={p.id}>{p.sku} {p.name}</option>)}</select></label>)}
        <ErrorNote>{err}</ErrorNote><button className={btn}>Create</button></form>}
    </div>
  );
}
