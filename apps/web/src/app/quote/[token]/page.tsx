'use client';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inr, inputCls, ErrorNote } from '@/components/ui';

export default function PublicQuotePage() {
  const { token } = useParams<{ token: string }>();
  const [q, setQ] = useState<any>(null); const [err, setErr] = useState(''); const [name, setName] = useState(''); const [note, setNote] = useState('');
  const load = useCallback(() => api(`/public/quotes/${token}`, { auth: false }).then(setQ).catch((e) => setErr(errMsg(e))), [token]);
  useEffect(() => { load(); }, [load]);
  // Paper is white: print in the light theme even when the device prefers dark.
  useEffect(() => {
    const root = document.documentElement; let dark = false;
    const before = () => { dark = root.classList.contains('dark'); root.classList.remove('dark'); };
    const after = () => { if (dark) root.classList.add('dark'); };
    window.addEventListener('beforeprint', before); window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);
  async function answer(kind: 'accept' | 'decline') { setErr(''); try { await post(`/public/quotes/${token}/${kind}`, { name, note: note || undefined }, false); await load(); } catch (e) { setErr(errMsg(e)); } }
  if (!q) return <main className="p-8"><p role={err ? 'alert' : undefined} className={err ? 'text-danger' : 'text-faint'}>{err || 'Loading…'}</p></main>;
  const money = (p: number) => (!q.currency || q.currency === 'INR' ? inr(p) : new Intl.NumberFormat('en-IN', { style: 'currency', currency: q.currency }).format(p / 100));
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 break-words"><p className="text-sm text-faint">{q.from}{q.gstin ? ` · GSTIN ${q.gstin}` : ''}</p><h1 className="text-2xl font-semibold">{q.number} · {q.title}</h1><p className="text-sm text-muted">Valid until {q.validUntil}</p></div>
        <button type="button" className={`no-print ${btn2}`} onClick={() => window.print()}>Print / PDF</button></div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-faint"><th>Description</th><th>HSN</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">GST</th><th className="text-right">Amount</th></tr></thead>
        <tbody>{q.lines.map((l: any, i: number) => <tr key={i} className="border-b border-line"><td className="py-1">{l.description}</td><td>{l.hsn}</td><td className="text-right">{l.quantity}</td><td className="text-right">{money(l.ratePaise)}</td><td className="text-right">{l.gstRate}%</td><td className="text-right">{money(l.taxablePaise)}</td></tr>)}</tbody></table></div>
      <dl className="ml-auto w-64 space-y-1 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{money(q.subtotalPaise)}</dd></div>
        <div className="flex justify-between"><dt>GST</dt><dd>{money(q.cgstPaise + q.sgstPaise + q.igstPaise)}</dd></div><div className="flex justify-between border-t pt-1 font-semibold"><dt>Total</dt><dd>{money(q.totalPaise)}</dd></div></dl>
      {q.notes && <p className="text-sm text-muted">{q.notes}</p>}
      {q.status === 'SENT' && !q.expired ? <div className="no-print space-y-2 rounded-lg bg-surface p-4 ring-1 ring-line">
        <label className="block text-sm">Your full name *<input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></label>
        <label className="block text-sm">Note (optional)<input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} className={inputCls} /></label>
        <div className="flex flex-wrap gap-2"><button className={btn} disabled={name.trim().length < 2} onClick={() => confirm(`Accept this quote for ${money(q.totalPaise)}?`) && answer('accept')}>Accept quote</button><button className={btn2} disabled={name.trim().length < 2} onClick={() => answer('decline')}>Decline</button></div></div>
        : <p role="status" className="font-medium">{q.expired ? 'This quote has expired.' : `This quote is ${q.status.toLowerCase()}.`}</p>}
      <ErrorNote>{err}</ErrorNote>
    </main>
  );
}
