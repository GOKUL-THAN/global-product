'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api, post, ApiError } from '@/lib/api';
import { btn, btn2, errMsg, inr, inputCls, useList } from '@/components/ui';
import { QuoteEditor } from '@/components/quote-editor';
import { useMe } from '@/lib/me';

export default function QuoteView() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const canWrite = useMe().permissions.includes('crm.write');
  const { data: q, error, reload } = useList<any>(() => api(`/crm/quotes/${id}`), [id]);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [editing, setEditing] = useState(false); const [note, setNote] = useState(''); const [link, setLink] = useState('');
  async function run(fn: () => Promise<string | void>) { setErr(''); setMsg(''); try { const m = await fn(); if (m) setMsg(m); reload(); } catch (e) { setErr(e instanceof ApiError ? e.message : errMsg(e)); } }
  if (error) return <p role="alert" className="text-red-600">{error}</p>; if (!q) return <p className="text-slate-500">Loading…</p>;
  if (editing) return <div className="max-w-4xl space-y-4"><h1 className="text-2xl font-semibold">Edit {q.number}</h1>
    <QuoteEditor quoteId={id} deals={[{ id: q.dealId, name: q.dealName }]} onSaved={() => { setEditing(false); reload(); }}
      initial={{ dealId: q.dealId, title: q.title, validUntil: q.validUntil, stateCode: q.stateCode ?? '', notes: q.notes ?? '', lines: q.lines.map((l: any) => ({ description: l.description, hsn: l.hsn ?? '', quantity: String(l.quantity), rate: String(l.ratePaise / 100), gstRate: String(l.gstRate) })) }} />
    <button className={btn2} onClick={() => setEditing(false)}>Cancel</button></div>;
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{q.number} · {q.title}</h1><div className="flex items-center gap-2"><button type="button" className={`no-print ${btn2}`} onClick={() => window.print()}>Print / PDF</button><span data-testid="quote-status" className="rounded bg-slate-100 px-2 py-1 text-sm">{q.expired ? 'SENT (expired)' : q.status}</span></div></div>
      <p className="text-sm text-slate-600">Deal: <Link className="text-indigo-600" href={`/crm/quotes?dealId=${q.dealId}`}>{q.dealName}</Link> · Valid until {q.validUntil}{q.decisionNote && <> · Note: {q.decisionNote}</>}</p>
      {err && <p role="alert" className="text-red-600">{err}</p>}{msg && <p role="status" className="text-green-700">{msg}</p>}
      <table className="w-full text-sm"><thead><tr className="border-b text-left text-slate-500"><th>Description</th><th>HSN</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">GST</th><th className="text-right">Amount</th></tr></thead>
        <tbody>{q.lines.map((l: any) => <tr key={l.id} className="border-b border-slate-100"><td className="py-1">{l.description}</td><td>{l.hsn}</td><td className="text-right">{l.quantity}</td><td className="text-right">{inr(l.ratePaise)}</td><td className="text-right">{l.gstRate}%</td><td className="text-right">{inr(l.taxablePaise)}</td></tr>)}</tbody></table>
      <dl className="ml-auto w-64 space-y-1 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{inr(q.subtotalPaise)}</dd></div>
        {q.intraState ? <><div className="flex justify-between"><dt>CGST</dt><dd>{inr(q.cgstPaise)}</dd></div><div className="flex justify-between"><dt>SGST</dt><dd>{inr(q.sgstPaise)}</dd></div></> : <div className="flex justify-between"><dt>IGST</dt><dd>{inr(q.igstPaise)}</dd></div>}
        <div className="flex justify-between border-t pt-1 font-semibold"><dt>Total</dt><dd data-testid="quote-total">{inr(q.totalPaise)}</dd></div></dl>
      {link && <p className="no-print rounded bg-amber-50 p-2 text-sm">Send this link to your customer (shown once; a new link replaces it): <code className="select-all break-all">{link}</code></p>}
      {q.status === 'ACCEPTED' && <p data-testid="invoice-state" className="text-sm">{q.invoiceId ? <>A draft invoice with these lines was created in Books. <Link className="text-indigo-600" href="/books/invoices">Open Books → Invoices</Link></> : 'The Books invoice is being prepared…'}</p>}
      {q.notes && <p className="text-sm text-slate-600">{q.notes}</p>}
      {canWrite && <div className="flex flex-wrap items-end gap-2">
        {q.status === 'DRAFT' && <><button className={btn2} onClick={() => setEditing(true)}>Edit</button><button className={btn} onClick={() => run(async () => { await post(`/crm/quotes/${id}/send`); return 'Marked as sent. (No email is sent — SMTP is not configured.)'; })}>Mark as sent</button>
          <button className={btn2} onClick={() => { if (confirm(`Delete ${q.number}?`)) run(async () => { await api(`/crm/quotes/${id}`, { method: 'DELETE' }); router.push('/crm/quotes'); }); }}>Delete</button></>}
        {q.status === 'SENT' && <><label className="text-sm">Decision note<input aria-label="Decision note" className={`${inputCls} block`} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button className={btn} onClick={() => run(async () => { await post(`/crm/quotes/${id}/accept`, { note: note || undefined }); return 'Accepted — the deal is now won.'; })}>Accept</button>
          <button className={btn2} onClick={() => run(async () => { await post(`/crm/quotes/${id}/reject`, { note }); return 'Rejected.'; })}>Reject</button></>}
        {q.status === 'SENT' && !q.expired && <button className={btn2} onClick={() => run(async () => { const r = await post(`/crm/quotes/${id}/share`); setLink(r.url); })}>Get customer link</button>}
        <button className={btn2} onClick={() => run(async () => { const c = await post(`/crm/quotes/${id}/duplicate`); router.push(`/crm/quotes/${c.id}`); })}>Duplicate</button></div>}
    </div>
  );
}
