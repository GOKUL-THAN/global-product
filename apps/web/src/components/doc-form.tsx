'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, post } from '@/lib/api';
import { useMe } from '@/lib/me';
import { btn, btn2, errMsg, inr, inputCls, useList } from '@/components/ui';

export interface DraftLine { description: string; hsn: string; quantity: string; rate: string; gstRate: string; cessRate?: string }
const blank = (): DraftLine => ({ description: '', hsn: '', quantity: '1', rate: '', gstRate: '18' });
const paise = (v: string) => Math.round(Number(v || 0) * 100);

/** Client-side preview only — the server recomputes every total. */
export function preview(lines: DraftLine[], intra: boolean) {
  let sub = 0, tax = 0, cess = 0;
  for (const l of lines) { const t = Math.round((Number(l.quantity || 0) * paise(l.rate) * 1000) / 1000); sub += t; tax += Math.round((t * Number(l.gstRate)) / 100); cess += Math.round((t * Number(l.cessRate || 0)) / 100); }
  return { sub, tax, cess, cgst: intra ? Math.floor(tax / 2) : 0, sgst: intra ? tax - Math.floor(tax / 2) : 0, igst: intra ? 0 : tax, total: sub + tax + cess };
}

export function DocForm({ kind, doc }: { kind: 'invoices' | 'bills'; doc?: any }) {
  const r = useRouter(); const inv = kind === 'invoices';
  const parties = useList(() => api(`/books/parties?kind=${inv ? 'CUSTOMER' : 'VENDOR'}&pageSize=100`), []);
  const accounts = useList(() => api('/books/accounts'), []);
  const me = useMe(); const org = { data: me.organizations.find((o) => o.id === me.organizationId) };
  const today = new Date().toISOString().slice(0, 10);
  const [partyId, setPartyId] = useState(doc ? doc.customerId ?? doc.vendorId : ''); const [issue, setIssue] = useState(doc ? doc.issueDate.slice(0, 10) : today);
  const [due, setDue] = useState(doc ? doc.dueDate.slice(0, 10) : today); const [pos, setPos] = useState(doc?.placeOfSupply ?? ''); const [notes, setNotes] = useState(doc?.notes ?? '');
  const [vendorRef, setVendorRef] = useState(doc?.vendorRef ?? ''); const [expId, setExpId] = useState(doc?.expenseAccountId ?? '');
  const [lines, setLines] = useState<DraftLine[]>(doc ? doc.lines.map((l: any) => ({ description: l.description, hsn: l.hsn ?? '', quantity: String(l.quantity), rate: String(l.ratePaise / 100), gstRate: String(l.gstRate), cessRate: String(Number(l.cessRate ?? 0) || '') })) : [blank()]);
  const [rcm, setRcm] = useState<boolean>(!!doc?.reverseCharge);
  const [currency, setCurrency] = useState('INR'); const [fxRate, setFxRate] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const orgState = org.data?.stateCode ?? org.data?.gstin?.slice(0, 2);
  const party = (parties.data?.items ?? []).find((p: any) => p.id === partyId);
  const effPos = pos || party?.stateCode || orgState;
  const t = preview(lines, !!effPos && effPos === orgState);
  const set = (i: number, k: keyof DraftLine, v: string) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    const body: any = { [inv ? 'customerId' : 'vendorId']: partyId, issueDate: issue, dueDate: due, notes: notes || undefined, placeOfSupply: pos || undefined,
      lines: lines.map((l) => ({ description: l.description, hsn: l.hsn || undefined, quantity: Number(l.quantity), ratePaise: paise(l.rate), gstRate: Number(l.gstRate), cessRate: l.cessRate ? Number(l.cessRate) : undefined })) };
    if (!doc && currency !== 'INR') { body.currency = currency; body.fxRate = Number(fxRate); }
    if (!inv) { body.vendorRef = vendorRef || undefined; body.expenseAccountId = expId; body.reverseCharge = rcm; }
    try { const saved = doc ? await api(`/books/${kind}/${doc.id}`, { method: 'PATCH', body: JSON.stringify(body) }) : await post(`/books/${kind}`, body); r.push(`/books/${kind}/${saved.id}`); }
    catch (x) { setErr(errMsg(x)); setBusy(false); }
  }
  return (
    <form onSubmit={save} className="max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold">{doc ? 'Edit' : 'New'} {inv ? 'invoice' : 'bill'}</h1>
      <div className="grid gap-3 rounded-lg bg-white p-4 ring-1 ring-slate-200 md:grid-cols-3">
        <label className="text-sm">{inv ? 'Customer' : 'Vendor'} *<select required value={partyId} onChange={(e) => setPartyId(e.target.value)} className={inputCls}><option value="">Select…</option>{(parties.data?.items ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="text-sm">Issue date *<input type="date" required value={issue} onChange={(e) => setIssue(e.target.value)} className={inputCls} /></label>
        <label className="text-sm">Due date *<input type="date" required value={due} onChange={(e) => setDue(e.target.value)} className={inputCls} /></label>
        <label className="text-sm">Place of supply (state code)<input value={pos} onChange={(e) => setPos(e.target.value)} placeholder={party?.stateCode ?? orgState ?? '27'} maxLength={2} className={inputCls} /></label>
        {!doc && <label className="text-sm">Currency<select value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputCls}>{['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'].map((c) => <option key={c}>{c}</option>)}</select></label>}
        {currency !== 'INR' && <label className="text-sm">Rate (₹ per {currency}) *<input type="number" step="0.000001" min="0.000001" required value={fxRate} onChange={(e) => setFxRate(e.target.value)} className={inputCls} /></label>}
        {!inv && <><label className="text-sm">Vendor bill no.<input value={vendorRef} onChange={(e) => setVendorRef(e.target.value)} className={inputCls} /></label>
          <label className="text-sm">Expense account *<select required value={expId} onChange={(e) => setExpId(e.target.value)} className={inputCls}><option value="">Select…</option>{(accounts.data ?? []).filter((a: any) => a.type === 'EXPENSE' && a.isActive).map((a: any) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></label></>}
      </div>
      <table className="w-full rounded-lg bg-white text-sm ring-1 ring-slate-200"><thead className="text-left text-slate-500"><tr><th className="p-2">Description</th><th>HSN/SAC</th><th>Qty</th><th>Rate (₹)</th><th>GST %</th><th>Cess %</th><th /></tr></thead>
        <tbody>{lines.map((l, i) => <tr key={i} className="border-t">
          <td className="p-2"><input aria-label={`Description ${i + 1}`} required value={l.description} onChange={(e) => set(i, 'description', e.target.value)} className={inputCls} /></td>
          <td><input aria-label={`HSN ${i + 1}`} value={l.hsn} onChange={(e) => set(i, 'hsn', e.target.value)} className={inputCls + ' w-24'} /></td>
          <td><input aria-label={`Quantity ${i + 1}`} type="number" step="0.001" min="0.001" required value={l.quantity} onChange={(e) => set(i, 'quantity', e.target.value)} className={inputCls + ' w-20'} /></td>
          <td><input aria-label={`Rate ${i + 1}`} type="number" step="0.01" min="0" required value={l.rate} onChange={(e) => set(i, 'rate', e.target.value)} className={inputCls + ' w-28'} /></td>
          <td><select aria-label={`GST ${i + 1}`} value={l.gstRate} onChange={(e) => set(i, 'gstRate', e.target.value)} className={inputCls + ' w-20'}>{[0, 5, 12, 18, 28].map((g) => <option key={g}>{g}</option>)}</select></td>
          <td><input aria-label={`Cess ${i + 1}`} type="number" step="0.01" min="0" max="400" value={l.cessRate ?? ''} onChange={(e) => set(i, 'cessRate', e.target.value)} className={inputCls + ' w-20'} /></td>
          <td>{lines.length > 1 && <button type="button" aria-label={`Remove line ${i + 1}`} className="px-2 text-red-600" onClick={() => setLines(lines.filter((_, j) => j !== i))}>✕</button>}</td></tr>)}</tbody></table>
      <button type="button" className={btn2} onClick={() => setLines([...lines, blank()])}>+ Add line</button>
      {!inv && <label className="block text-sm"><input type="checkbox" checked={rcm} onChange={(e) => setRcm(e.target.checked)} /> Reverse charge: we pay the GST to the government, not the vendor</label>}
      <label className="block text-sm">Notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inputCls} /></label>
      <div className="ml-auto w-64 space-y-1 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200" aria-label="Totals preview">
        <div className="flex justify-between"><span>Subtotal</span><span>{inr(t.sub)}</span></div>
        {t.igst > 0 ? <div className="flex justify-between"><span>IGST</span><span>{inr(t.igst)}</span></div> : <><div className="flex justify-between"><span>CGST</span><span>{inr(t.cgst)}</span></div><div className="flex justify-between"><span>SGST</span><span>{inr(t.sgst)}</span></div></>}
        {t.cess > 0 && <div className="flex justify-between"><span>Cess</span><span>{inr(t.cess)}</span></div>}
        <div className="flex justify-between border-t pt-1 font-semibold"><span>{rcm ? 'Payable to vendor' : 'Total'}</span><span>{inr(rcm ? t.sub : t.total)}</span></div><p className="text-xs text-slate-400">{currency !== 'INR' && `Line rates and this preview are in ${currency}; the books record rupees. `}Final amounts are calculated by the server.</p></div>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2"><button disabled={busy} className={btn}>{busy ? 'Saving…' : 'Save draft'}</button><button type="button" className={btn2} onClick={() => r.back()}>Cancel</button></div>
    </form>
  );
}
