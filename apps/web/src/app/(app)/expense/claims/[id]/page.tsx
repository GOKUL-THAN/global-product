'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, post, upload } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { btn, btn2, DataTable, errMsg, FormModal, inr, Kpi, UploadModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

const CATEGORIES = ['TRAVEL', 'MEALS', 'LODGING', 'SUPPLIES', 'SOFTWARE', 'MILEAGE', 'OTHER'];

export default function Claim() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const me = useMe(); const finance = me.permissions.includes('books.admin');
  const { data: c, error, reload } = useList(() => api(`/expense/claims/${id}`), [id]);
  const accounts = useList(() => (finance ? api('/books/accounts') : Promise.resolve([])), [finance]);
  const [err, setErr] = useState(''); const [modal, setModal] = useState<'line' | 'reject' | 'pay' | null>(null); const [receiptFor, setReceiptFor] = useState('');
  const [scan, setScan] = useState<Record<string, string> | null>(null); const [reading, setReading] = useState(false);
  const canScan = me.products.some((p) => p.key === 'ai') && me.permissions.includes('ai.read');
  async function readReceipt(file?: File) {
    if (!file) return;
    setErr(''); setReading(true);
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await upload('/ai/receipt', fd);
      const inr = !r.currency || r.currency === 'INR', amount = r.amountMinor ? String(r.amountMinor / 100) : '';
      setScan({ date: r.date ?? new Date().toISOString().slice(0, 10), category: r.category, description: r.merchant ?? '', ...(inr ? { amount } : { currency: r.currency, foreign: amount }) });
      setModal('line');
    } catch (e) { setErr(errMsg(e)); } finally { setReading(false); }
  }
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!c) return <p className="text-slate-500">Loading…</p>;
  const editable = c.isMine && ['DRAFT', 'REJECTED'].includes(c.status);
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(errMsg(e)); } };
  const banks = (accounts.data ?? []).filter((a: any) => a.type === 'ASSET' && ['BANK', 'CASH', null].includes(a.systemKey));
  return (
    <div className="space-y-4">
      <Link href="/expense" className="text-sm text-indigo-600">← Expense claims</Link>
      <h1 className="text-2xl font-semibold">{c.code} · {c.title} <span className="text-base font-normal text-slate-500">{c.status}</span></h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-3"><Kpi label="Total" value={inr(c.totalPaise)} /><Kpi label="Claimant" value={c.claimant} /><Kpi label="Project" value={c.project ? c.project.code : '—'} /></section>
      {c.decisionNote && <p className="rounded bg-slate-100 p-2 text-sm">Approver note: {c.decisionNote}</p>}
      <DataTable rows={c.lines} empty="No expense lines yet" columns={[
        { header: 'Date', cell: (l: any) => l.date.slice(0, 10) }, { header: 'Category', cell: (l: any) => l.category }, { header: 'Description', cell: (l: any) => l.description }, { header: 'Amount', cell: (l: any) => inr(l.amountPaise) },
        { header: 'Receipt', cell: (l: any) => <span className="space-x-2">{l.hasReceipt ? <button className="text-indigo-600" onClick={() => act(() => downloadFile(`/expense/claims/${id}/lines/${l.id}/receipt`, l.receiptName))}>{l.receiptName}</button> : '—'}{l.duplicateReceipt && <span className="rounded bg-amber-100 px-1 text-xs text-amber-800">Same receipt file used on another line</span>}{editable && <button className="text-indigo-600" onClick={() => setReceiptFor(l.id)}>{l.hasReceipt ? 'Replace' : 'Attach'}</button>}</span> },
        { header: '', cell: (l: any) => editable && <button className="text-red-600" onClick={() => act(() => api(`/expense/claims/${id}/lines/${l.id}`, { method: 'DELETE' }))}>Remove</button> },
      ]} />
      {Number(c.advancePaise) > 0 && <p className="text-sm">{inr(Number(c.advancePaise))} was set off against an advance.</p>}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <div className="flex flex-wrap gap-2">
        {editable && <><button className={btn2} onClick={() => { setScan(null); setModal('line'); }}>Add expense</button>{canScan && <label className={`${btn2} cursor-pointer`}>{reading ? 'Reading…' : 'Fill from receipt (AI)'}<input type="file" accept="application/pdf,image/png,image/jpeg" className="sr-only" disabled={reading} onChange={(e) => { readReceipt(e.target.files?.[0]); e.target.value = ''; }} /></label>}<button className={btn} onClick={() => act(() => post(`/expense/claims/${id}/submit`))}>Submit for approval</button>
          <button className={btn2} onClick={async () => { if (!confirm('Delete this claim?')) return; try { await api(`/expense/claims/${id}`, { method: 'DELETE' }); router.push('/expense'); } catch (e) { setErr(errMsg(e)); } }}>Delete claim</button></>}
        {c.canDecide && <><button className={btn} onClick={() => act(() => post(`/expense/claims/${id}/decision`, { action: 'approve' }))}>Approve</button><button className={btn2} onClick={() => setModal('reject')}>Reject</button></>}
        {finance && c.status === 'APPROVED' && <button className={btn} onClick={() => setModal('pay')}>Record reimbursement</button>}
      </div>
      {c.status === 'APPROVED' && <p className="text-sm text-slate-600">{c.journalPosted ? 'Posted to Books as an amount owed to the claimant.' : 'Waiting to be posted to Books.'}</p>}
      {c.status === 'REIMBURSED' && <p className="text-sm text-slate-600">Reimbursed on {c.reimbursedAt?.slice(0, 10)} {c.reimburseRef ? `(${c.reimburseRef})` : ''}. This app records the payment; it does not move money.</p>}
      {modal === 'line' && <FormModal title="Add expense" submitLabel="Add" onClose={() => setModal(null)} initial={scan ?? { date: new Date().toISOString().slice(0, 10), category: 'TRAVEL' }}
        onSubmit={async (v) => { await post(`/expense/claims/${id}/lines`, { date: v.date, category: v.category, description: v.description, amountPaise: v.amount ? Math.round(Number(v.amount) * 100) : undefined, distanceKm: v.km ? Number(v.km) : undefined, currency: v.currency?.toUpperCase(), foreignAmount: v.foreign ? Math.round(Number(v.foreign) * 100) : undefined, fxRate: v.fx ? Number(v.fx) : undefined }); reload(); }}
        fields={[{ name: 'date', label: 'Date', type: 'date', required: true }, { name: 'category', label: 'Category', type: 'select', required: true, options: CATEGORIES.map((x) => ({ value: x, label: x })) }, { name: 'description', label: 'Description', required: true }, { name: 'amount', label: 'Amount (₹) — leave blank for mileage or foreign currency', type: 'number' }, { name: 'km', label: 'Distance in km (mileage)', type: 'number' }, { name: 'currency', label: 'Foreign currency code, e.g. USD' }, { name: 'foreign', label: 'Amount in that currency', type: 'number' }, { name: 'fx', label: 'Exchange rate to ₹', type: 'number' }]} />}
      {modal === 'reject' && <FormModal title="Reject claim" submitLabel="Reject" onClose={() => setModal(null)} onSubmit={async (v) => { await post(`/expense/claims/${id}/decision`, { action: 'reject', note: v.note }); reload(); }} fields={[{ name: 'note', label: 'Reason', type: 'textarea', required: true }]} />}
      {modal === 'pay' && <FormModal title="Record reimbursement" submitLabel="Record" onClose={() => setModal(null)} initial={{ date: new Date().toISOString().slice(0, 10) }}
        onSubmit={async (v) => { await post(`/expense/claims/${id}/reimburse`, v); reload(); }}
        fields={[{ name: 'paidFromId', label: 'Paid from', type: 'select', required: true, options: banks.map((a: any) => ({ value: a.id, label: `${a.code} ${a.name}` })) }, { name: 'date', label: 'Payment date', type: 'date', required: true }, { name: 'reference', label: 'Reference' }]} />}
      {receiptFor && <UploadModal title="Attach receipt (PDF, PNG or JPEG)" onClose={() => setReceiptFor('')} onSubmit={async (fd) => { await upload(`/expense/claims/${id}/lines/${receiptFor}/receipt`, fd); reload(); }} />}
    </div>
  );
}
