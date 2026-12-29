'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { btn, btn2, errMsg, inputCls, card, ErrorNote } from '@/components/ui';

export interface QuoteForm { dealId: string; title: string; validUntil: string; stateCode: string; notes: string; currency?: string; fxRate?: string; lines: { description: string; hsn: string; quantity: string; rate: string; gstRate: string }[] }
const blank = { description: '', hsn: '', quantity: '1', rate: '', gstRate: '18' };
export const emptyQuote = (dealId = ''): QuoteForm => ({ dealId, title: '', validUntil: new Date(Date.now() + 30 * 86400e3).toISOString().slice(0, 10), stateCode: '', notes: '', lines: [{ ...blank }] });
const rs = (p: number, currency = 'INR') => new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(p / 100);

/** Same integer rounding as the server (half-up per line), used only for the preview; the server's figures are the ones saved. */
function preview(lines: QuoteForm['lines']) {
  let sub = 0n, tax = 0n;
  for (const l of lines) {
    const q = Number(l.quantity), r = Number(l.rate); if (!Number.isFinite(q) || !Number.isFinite(r) || q <= 0 || r < 0) continue;
    const taxable = (BigInt(Math.round(r * 100)) * BigInt(Math.round(q * 1000)) + 500n) / 1000n; sub += taxable; tax += (taxable * BigInt(Number(l.gstRate)) + 50n) / 100n;
  }
  return { sub: Number(sub), tax: Number(tax) };
}

export function QuoteEditor({ initial, quoteId, deals, onSaved }: { initial: QuoteForm; quoteId?: string; deals: { id: string; name: string }[]; onSaved: (id: string) => void }) {
  const [f, setF] = useState(initial); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: keyof QuoteForm, v: string) => setF((s) => ({ ...s, [k]: v }));
  const setLine = (i: number, k: string, v: string) => setF((s) => ({ ...s, lines: s.lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
  const p = preview(f.lines);
  const [books, setBooks] = useState<any[]>([]);
  useEffect(() => { api('/crm/price-books').then(setBooks).catch(() => setBooks([])); }, []);
  const addFromBook = (key: string) => {
    const [b, i] = key.split(':').map(Number); const it = books[b]?.items[i]; if (!it) return;
    const line = { description: it.description, hsn: it.hsn ?? '', quantity: '1', rate: String(it.ratePaise / 100), gstRate: String(it.gstRate) };
    setF((s) => ({ ...s, lines: [...s.lines.filter((l) => l.description || l.rate), line] }));
  };
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const body: any = { title: f.title, validUntil: f.validUntil, notes: f.notes || undefined, stateCode: f.stateCode || undefined,
        lines: f.lines.map((l) => ({ description: l.description, hsn: l.hsn || undefined, quantity: Number(l.quantity), ratePaise: Math.round(Number(l.rate) * 100), gstRate: Number(l.gstRate) })) };
      if (!quoteId && f.currency && f.currency !== 'INR') Object.assign(body, { currency: f.currency, fxRate: Number(f.fxRate) });
      if (f.lines.some((l) => !l.description.trim() || l.rate === '' || Number.isNaN(Number(l.rate)))) throw new Error('Every line needs a description and a rate');
      const q = quoteId ? await api(`/crm/quotes/${quoteId}`, { method: 'PATCH', body: JSON.stringify(body) }) : await api('/crm/quotes', { method: 'POST', body: JSON.stringify({ ...body, dealId: f.dealId }) });
      onSaved(q.id);
    } catch (e2) { setErr(e2 instanceof ApiError ? e2.message : errMsg(e2)); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className={`${card} space-y-4 p-4`}>
      <ErrorNote>{err}</ErrorNote>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">Deal *<select aria-label="Deal" required disabled={!!quoteId} className={`${inputCls} block w-full`} value={f.dealId} onChange={(e) => set('dealId', e.target.value)}><option value="">Select a deal…</option>{deals.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="text-sm">Title *<input aria-label="Title" required className={`${inputCls} block w-full`} value={f.title} onChange={(e) => set('title', e.target.value)} /></label>
        <label className="text-sm">Valid until *<input aria-label="Valid until" type="date" required className={`${inputCls} block w-full`} value={f.validUntil} onChange={(e) => set('validUntil', e.target.value)} /></label>
        <label className="text-sm">Customer GST state code (blank = same state as you)<input aria-label="State code" className={`${inputCls} block w-full`} maxLength={2} value={f.stateCode} onChange={(e) => set('stateCode', e.target.value)} /></label>
      </div>
      {!quoteId && <div className="flex flex-wrap gap-3">
        <label className="text-sm">Currency<select aria-label="Currency" className={`${inputCls} block`} value={f.currency ?? 'INR'} onChange={(e) => set('currency', e.target.value)}>{['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'].map((c) => <option key={c}>{c}</option>)}</select></label>
        {(f.currency ?? 'INR') !== 'INR' && <label className="text-sm">Rupees per 1 {f.currency} *<input aria-label="Exchange rate" type="number" step="0.000001" min="0.000001" required className={`${inputCls} block`} value={f.fxRate ?? ''} onChange={(e) => set('fxRate', e.target.value)} /></label>}
      </div>}
      <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm"><thead><tr className="text-left text-faint"><th>Description *</th><th>HSN/SAC</th><th>Qty</th><th>Rate ({(f.currency ?? 'INR') === 'INR' ? '₹' : f.currency})</th><th>GST %</th><th /></tr></thead><tbody>
        {f.lines.map((l, i) => <tr key={i}>
          <td><input aria-label={`Line ${i + 1} description`} className={`${inputCls} w-full`} value={l.description} onChange={(e) => setLine(i, 'description', e.target.value)} /></td>
          <td><input aria-label={`Line ${i + 1} HSN`} className={`${inputCls} w-24`} value={l.hsn} onChange={(e) => setLine(i, 'hsn', e.target.value)} /></td>
          <td><input aria-label={`Line ${i + 1} quantity`} type="number" step="0.001" className={`${inputCls} w-20`} value={l.quantity} onChange={(e) => setLine(i, 'quantity', e.target.value)} /></td>
          <td><input aria-label={`Line ${i + 1} rate`} type="number" step="0.01" className={`${inputCls} w-28`} value={l.rate} onChange={(e) => setLine(i, 'rate', e.target.value)} /></td>
          <td><select aria-label={`Line ${i + 1} GST`} className={inputCls} value={l.gstRate} onChange={(e) => setLine(i, 'gstRate', e.target.value)}>{[0, 5, 12, 18, 28].map((g) => <option key={g}>{g}</option>)}</select></td>
          <td>{f.lines.length > 1 && <button type="button" aria-label={`Remove line ${i + 1}`} className="text-xs text-danger" onClick={() => setF((s) => ({ ...s, lines: s.lines.filter((_, j) => j !== i) }))}>Remove</button>}</td></tr>)}
      </tbody></table></div>
      <button type="button" className={btn2} onClick={() => setF((s) => ({ ...s, lines: [...s.lines, { ...blank }] }))}>Add line</button>
      {books.some((b) => b.items.length) && <select aria-label="Add from price book" className={`${inputCls} ml-2 !w-auto max-w-full`} value="" onChange={(e) => addFromBook(e.target.value)}><option value="">Add from price book…</option>{books.map((b, x) => <optgroup key={b.id} label={b.name}>{b.items.map((it: any, i: number) => <option key={i} value={`${x}:${i}`}>{it.description} – {rs(it.ratePaise)}</option>)}</optgroup>)}</select>}
      <label className="block text-sm">Notes<textarea aria-label="Notes" className={`${inputCls} block w-full`} rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></label>
      <div className="text-right text-sm" data-testid="preview">Subtotal {rs(p.sub, f.currency)} · GST {rs(p.tax, f.currency)} · <b>Total {rs(p.sub + p.tax, f.currency)}</b><div className="text-xs text-faint">CGST/SGST or IGST split is calculated on save.</div></div>
      <button className={btn} disabled={busy}>{quoteId ? 'Save changes' : 'Create quote'}</button>
    </form>
  );
}
