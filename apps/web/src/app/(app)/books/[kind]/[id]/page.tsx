'use client';
import { CustomFields } from '@/components/custom-fields';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, FormModal, inr, useList } from '@/components/ui';
import { DocForm } from '@/components/doc-form';
import { useMe } from '@/lib/me';

export default function Doc() {
  const { kind, id } = useParams<{ kind: string; id: string }>(); const r = useRouter();
  const inv = kind === 'invoices'; const canWrite = useMe().permissions.includes('books.write');
  const { data: d, error, reload } = useList(() => api(`/books/${kind}/${id}`), [kind, id]);
  const accounts = useList(() => api('/books/accounts'), []);
  const [paying, setPaying] = useState(false); const [editing, setEditing] = useState(false); const [msg, setMsg] = useState('');
  if (kind !== 'invoices' && kind !== 'bills') return <p role="alert">Unknown document type</p>;
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!d) return <p className="text-slate-500">Loading…</p>;
  if (editing) return <DocForm kind={kind} doc={d} />;
  const party = inv ? d.customer : d.vendor; const out = d.totalPaise - d.paidPaise - d.creditedPaise;
  const act = async (fn: () => Promise<unknown>, after?: () => void) => { setMsg(''); try { await fn(); after ? after() : reload(); } catch (e) { setMsg(errMsg(e)); } };
  const foreign = d.currency !== 'INR';
  const bank = (accounts.data ?? []).filter((a: any) => a.type === 'ASSET' && (a.systemKey === 'BANK' || a.systemKey === 'CASH' || !a.systemKey) && a.isActive);
  return (
    <div className="max-w-4xl space-y-4">
      <Link href={`/books/${kind}`} className="text-sm text-indigo-600">← {kind}</Link>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{inv ? 'Invoice' : 'Bill'} {d.number ?? '(draft)'} <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-sm font-normal">{d.status}</span></h1>
        <div className="no-print flex gap-2">
          <button type="button" className={btn2} onClick={() => window.print()}>Print / PDF</button>
          {canWrite && <>
          {d.status === 'DRAFT' && <><button className={btn} onClick={() => act(() => post(`/books/${kind}/${id}/${inv ? 'send' : 'approve'}`))}>{inv ? 'Issue invoice' : 'Approve bill'}</button>{!d.purchaseOrderId && !foreign && <button className={btn2} onClick={() => setEditing(true)}>Edit</button>}
            <button className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600" onClick={() => confirm('Delete this draft?') && act(() => api(`/books/${kind}/${id}`, { method: 'DELETE' }), () => r.push(`/books/${kind}`))}>Delete</button></>}
          {['SENT', 'OPEN', 'PARTIAL'].includes(d.status) && <button className={btn} onClick={() => setPaying(true)}>{inv ? 'Record payment' : 'Pay bill'}</button>}
          {['SENT', 'OPEN', 'PARTIAL'].includes(d.status) && d.paidPaise === 0 && d.creditedPaise === 0 && <button className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600" onClick={() => confirm('Void this document? A reversing journal entry will be posted.') && act(() => post(`/books/${kind}/${id}/void`))}>Void</button>}</>}</div></div>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <dl className="grid gap-3 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200 md:grid-cols-4">
        <div><dt className="text-xs text-slate-500">{inv ? 'Customer' : 'Vendor'}</dt><dd>{party.name}</dd></div><div><dt className="text-xs text-slate-500">GSTIN</dt><dd>{party.gstin ?? '—'}</dd></div>
        <div><dt className="text-xs text-slate-500">Issued</dt><dd>{d.issueDate.slice(0, 10)}</dd></div><div><dt className="text-xs text-slate-500">Due</dt><dd>{d.dueDate.slice(0, 10)}</dd></div>
        <div><dt className="text-xs text-slate-500">Place of supply</dt><dd>{d.placeOfSupply}</dd></div>
        {foreign && <div><dt className="text-xs text-slate-500">Foreign amount</dt><dd>{d.currency} {(d.foreignTotal / 100).toFixed(2)} at ₹{Number(d.fxRate)}; {(d.foreignPaid / 100).toFixed(2)} settled</dd></div>}</dl>
      <table className="w-full rounded-lg bg-white text-sm ring-1 ring-slate-200"><thead className="text-left text-slate-500"><tr><th className="p-2">Description</th><th>HSN</th><th>Qty</th><th>Rate</th><th>GST</th><th className="text-right">Taxable</th></tr></thead>
        <tbody>{d.lines.map((l: any) => <tr key={l.id} className="border-t"><td className="p-2">{l.description}</td><td>{l.hsn ?? '—'}</td><td>{Number(l.quantity)}</td><td>{inr(l.ratePaise)}</td><td>{l.gstRate}%</td><td className="text-right">{inr(l.taxablePaise)}</td></tr>)}</tbody></table>
      <div className="ml-auto w-64 space-y-1 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200">
        <div className="flex justify-between"><span>Subtotal</span><span>{inr(d.subtotalPaise)}</span></div>
        {d.igstPaise > 0 ? <div className="flex justify-between"><span>IGST</span><span>{inr(d.igstPaise)}</span></div> : <><div className="flex justify-between"><span>CGST</span><span>{inr(d.cgstPaise)}</span></div><div className="flex justify-between"><span>SGST</span><span>{inr(d.sgstPaise)}</span></div></>}
        <div className="flex justify-between border-t pt-1 font-semibold"><span>Total</span><span>{inr(d.totalPaise)}</span></div>
        <div className="flex justify-between"><span>Paid</span><span>{inr(d.paidPaise)}</span></div>{d.creditedPaise > 0 && <div className="flex justify-between"><span>{inv ? 'Credit notes' : 'Debit notes'}</span><span>{inr(d.creditedPaise)}</span></div>}<div className="flex justify-between font-semibold"><span>Balance due</span><span>{inr(out)}</span></div></div>
      {d.payments.length > 0 && <section><h2 className="mb-1 font-medium">Payments</h2><ul className="rounded-lg bg-white text-sm ring-1 ring-slate-200">{d.payments.map((p: any) => <li key={p.id} className="flex justify-between border-b p-3 last:border-0"><span>{p.date.slice(0, 10)} · {p.method}{p.reference && ` · ${p.reference}`}</span><span>{inr(p.amountPaise)}</span></li>)}</ul></section>}
      {paying && <FormModal title={inv ? 'Record payment' : 'Pay bill'} onClose={() => setPaying(false)} submitLabel="Record"
        initial={{ amount: String((foreign ? d.foreignTotal - d.foreignPaid : out) / 100), date: new Date().toISOString().slice(0, 10), ...(foreign ? { fxRate: String(Number(d.fxRate)) } : {}) }}
        onSubmit={async (v) => { const minor = (x?: string) => Math.round(Number(x ?? 0) * 100); await post('/books/payments', { kind: inv ? 'RECEIVED' : 'MADE', documentId: id, ...(foreign ? { foreignAmount: minor(v.amount), fxRate: Number(v.fxRate) } : { amountPaise: minor(v.amount) }), tdsPaise: v.tds ? minor(v.tds) : undefined, date: v.date, accountId: v.accountId, method: v.method, reference: v.reference }); reload(); }}
        fields={[{ name: 'amount', label: `Amount (${foreign ? d.currency : '₹'}), including any TDS`, type: 'number', required: true }, ...(foreign ? [{ name: 'fxRate', label: `Rate today (₹ per ${d.currency})`, type: 'number' as const, required: true }] : []), { name: 'tds', label: 'TDS deducted (₹)', type: 'number' }, { name: 'date', label: 'Date', type: 'date', required: true }, { name: 'accountId', label: inv ? 'Deposit to' : 'Paid from', type: 'select', required: true, options: bank.map((a: any) => ({ value: a.id, label: `${a.code} ${a.name}` })) },
          { name: 'method', label: 'Method', type: 'select', required: true, options: ['BANK', 'CASH', 'UPI', 'CARD', 'CHEQUE'].map((m) => ({ value: m, label: m })) }, { name: 'reference', label: 'Reference' }]} />}
      {inv && <CustomFields entity="invoice" recordId={id} />}
    </div>
  );
}
