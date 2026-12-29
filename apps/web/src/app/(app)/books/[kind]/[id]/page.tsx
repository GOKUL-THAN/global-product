'use client';
import { CustomFields } from '@/components/custom-fields';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, FormModal, inr, useList, Badge, ErrorNote, Loading, btnDanger, card } from '@/components/ui';
import { DocForm } from '@/components/doc-form';
import { useMe } from '@/lib/me';
import { formatDay, todayISO } from '@/lib/format';

export default function Doc() {
  const { kind, id } = useParams<{ kind: string; id: string }>(); const r = useRouter();
  const inv = kind === 'invoices'; const canWrite = useMe().permissions.includes('books.write');
  const { data: d, error, reload } = useList(() => api(`/books/${kind}/${id}`), [kind, id]);
  const accounts = useList(() => api('/books/accounts'), []);
  const [paying, setPaying] = useState(false); const [editing, setEditing] = useState(false); const [msg, setMsg] = useState('');
  if (kind !== 'invoices' && kind !== 'bills') return <ErrorNote>Unknown document type</ErrorNote>;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!d) return <Loading />;
  if (editing) return <DocForm kind={kind} doc={d} />;
  const party = inv ? d.customer : d.vendor; const out = d.totalPaise - d.paidPaise - d.creditedPaise;
  const act = async (fn: () => Promise<unknown>, after?: () => void) => { setMsg(''); try { await fn(); after ? after() : reload(); } catch (e) { setMsg(errMsg(e)); } };
  const gst = d.taxRegime === 'IN_GST';
  // Books screens format with the company's base currency, so this is the symbol of the books.
  const symbol = inr(0).replace(/[\d.,\s]/g, '');
  const foreign = Number(d.fxRate) !== 1 || d.foreignTotal !== null;
  const bank = (accounts.data ?? []).filter((a: any) => a.type === 'ASSET' && (a.systemKey === 'BANK' || a.systemKey === 'CASH' || !a.systemKey) && a.isActive);
  return (
    <div className="max-w-4xl space-y-4">
      <Link href={`/books/${kind}`} className="text-sm text-accent-text">← {kind}</Link>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{inv ? 'Invoice' : 'Bill'} {d.number ?? '(draft)'} <Badge tone={d.status === 'PAID' ? 'success' : d.status === 'PARTIAL' ? 'warn' : d.status === 'VOID' ? 'danger' : ['SENT', 'OPEN'].includes(d.status) ? 'accent' : 'neutral'}>{d.status}</Badge></h1>
        <div className="no-print flex flex-wrap gap-2">
          <button type="button" className={btn2} onClick={() => window.print()}>Print / PDF</button>
          {canWrite && <>
          {d.status === 'DRAFT' && <><button className={btn} onClick={() => act(() => post(`/books/${kind}/${id}/${inv ? 'send' : 'approve'}`))}>{inv ? 'Issue invoice' : 'Approve bill'}</button>{!d.purchaseOrderId && !foreign && <button className={btn2} onClick={() => setEditing(true)}>Edit</button>}
            <button className={btnDanger} onClick={() => confirm('Delete this draft?') && act(() => api(`/books/${kind}/${id}`, { method: 'DELETE' }), () => r.push(`/books/${kind}`))}>Delete</button></>}
          {['SENT', 'OPEN', 'PARTIAL'].includes(d.status) && <button className={btn} onClick={() => setPaying(true)}>{inv ? 'Record payment' : 'Pay bill'}</button>}
          {['SENT', 'OPEN', 'PARTIAL'].includes(d.status) && d.paidPaise === 0 && d.creditedPaise === 0 && <button className={btnDanger} onClick={() => confirm('Void this document? A reversing journal entry will be posted.') && act(() => post(`/books/${kind}/${id}/void`))}>Void</button>}</>}</div></div>
      <ErrorNote>{msg}</ErrorNote>
      <dl className={`grid gap-3 p-4 text-sm md:grid-cols-4 ${card}`}>
        <div><dt className="text-xs text-faint">{inv ? 'Customer' : 'Vendor'}</dt><dd>{party.name}</dd></div><div><dt className="text-xs text-faint">{gst ? 'GSTIN' : 'Tax number'}</dt><dd>{party.gstin ?? '—'}</dd></div>
        <div><dt className="text-xs text-faint">Issued</dt><dd>{formatDay(d.issueDate)}</dd></div><div><dt className="text-xs text-faint">Due</dt><dd>{formatDay(d.dueDate)}</dd></div>
        {gst && <div><dt className="text-xs text-faint">Place of supply</dt><dd>{d.placeOfSupply}</dd></div>}
        {foreign && <div><dt className="text-xs text-faint">Foreign amount</dt><dd>{d.currency} {(d.foreignTotal / 100).toFixed(2)} at {symbol}{Number(d.fxRate)}; {(d.foreignPaid / 100).toFixed(2)} settled</dd></div>}</dl>
      <div className={`overflow-x-auto ${card}`}><table className="w-full min-w-[32rem] text-sm"><thead className="text-left text-faint"><tr><th className="p-2">Description</th><th>HSN</th><th>Qty</th><th>Rate</th><th>{gst ? 'GST' : 'Tax'}</th><th className="text-right">Taxable</th></tr></thead>
        <tbody>{d.lines.map((l: any) => <tr key={l.id} className="border-t"><td className="p-2">{l.description}</td><td>{l.hsn ?? '—'}</td><td>{Number(l.quantity)}</td><td>{inr(l.ratePaise)}</td><td>{gst ? `${l.gstRate}%` : l.taxCode ? `${l.taxCode} (${l.taxRateBps / 100}%)` : 'No tax code'}</td><td className="text-right">{inr(l.taxablePaise)}</td></tr>)}</tbody></table></div>
      <div className={`ml-auto w-64 space-y-1 p-4 text-sm ${card}`}>
        <div className="flex justify-between"><span>Subtotal</span><span>{inr(d.subtotalPaise)}</span></div>
        {!gst ? <div className="flex justify-between"><span>Tax</span><span>{inr(d.otherTaxPaise)}</span></div> : d.igstPaise > 0 ? <div className="flex justify-between"><span>IGST</span><span>{inr(d.igstPaise)}</span></div> : <><div className="flex justify-between"><span>CGST</span><span>{inr(d.cgstPaise)}</span></div><div className="flex justify-between"><span>SGST</span><span>{inr(d.sgstPaise)}</span></div></>}
        <div className="flex justify-between border-t pt-1 font-semibold"><span>Total</span><span>{inr(d.totalPaise)}</span></div>
        <div className="flex justify-between"><span>Paid</span><span>{inr(d.paidPaise)}</span></div>{d.creditedPaise > 0 && <div className="flex justify-between"><span>{inv ? 'Credit notes' : 'Debit notes'}</span><span>{inr(d.creditedPaise)}</span></div>}<div className="flex justify-between font-semibold"><span>Balance due</span><span>{inr(out)}</span></div></div>
      {d.payments.length > 0 && <section><h2 className="mb-1 font-medium">Payments</h2><ul className={`text-sm ${card}`}>{d.payments.map((p: any) => <li key={p.id} className="flex flex-wrap justify-between gap-2 border-b p-3 last:border-0"><span>{formatDay(p.date)} · {p.method}{p.reference && ` · ${p.reference}`}</span><span>{inr(p.amountPaise)}</span></li>)}</ul></section>}
      {paying && <FormModal title={inv ? 'Record payment' : 'Pay bill'} onClose={() => setPaying(false)} submitLabel="Record"
        initial={{ amount: String((foreign ? d.foreignTotal - d.foreignPaid : out) / 100), date: todayISO(), ...(foreign ? { fxRate: String(Number(d.fxRate)) } : {}) }}
        onSubmit={async (v) => { const minor = (x?: string) => Math.round(Number(x ?? 0) * 100); await post('/books/payments', { kind: inv ? 'RECEIVED' : 'MADE', documentId: id, ...(foreign ? { foreignAmount: minor(v.amount), fxRate: Number(v.fxRate) } : { amountPaise: minor(v.amount) }), tdsPaise: v.tds ? minor(v.tds) : undefined, date: v.date, accountId: v.accountId, method: v.method, reference: v.reference }); reload(); }}
        fields={[{ name: 'amount', label: `Amount (${foreign ? d.currency : symbol}), including any TDS`, type: 'number', required: true }, ...(foreign ? [{ name: 'fxRate', label: `Rate today (${symbol} per ${d.currency})`, type: 'number' as const, required: true }] : []), { name: 'tds', label: `TDS deducted (${symbol})`, type: 'number' }, { name: 'date', label: 'Date', type: 'date', required: true }, { name: 'accountId', label: inv ? 'Deposit to' : 'Paid from', type: 'select', required: true, options: bank.map((a: any) => ({ value: a.id, label: `${a.code} ${a.name}` })) },
          { name: 'method', label: 'Method', type: 'select', required: true, options: ['BANK', 'CASH', 'UPI', 'CARD', 'CHEQUE'].map((m) => ({ value: m, label: m })) }, { name: 'reference', label: 'Reference' }]} />}
      {inv && <CustomFields entity="invoice" recordId={id} />}
    </div>
  );
}
