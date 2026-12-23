'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn2, DataTable, errMsg, inr, Kpi, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function SubscriptionDetail() {
  const { id } = useParams<{ id: string }>(); const canWrite = useMe().permissions.includes('billing.write'); const [err, setErr] = useState('');
  const { data: s, error, reload } = useList(() => api(`/billing/subscriptions/${id}`), [id]);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!s) return <p className="text-slate-500">Loading…</p>;
  const set = async (status: string) => { setErr(''); try { await api(`/billing/subscriptions/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <Link href="/billing" className="text-sm text-indigo-600">← Subscriptions</Link>
      <h1 className="text-2xl font-semibold">{s.code} · {s.customer} <span className="text-base font-normal text-slate-500">{s.status}</span></h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4"><Kpi label="Plan" value={<span className="text-base">{s.plan.name}</span>} /><Kpi label={`Per ${s.plan.interval.toLowerCase()} period, before GST`} value={inr(s.ratePaise * s.quantity)} /><Kpi label="Next billing" value={<span className="text-base">{s.status === 'ACTIVE' ? s.nextBillingDate.slice(0, 10) : '—'}</span>} /><Kpi label="Invoices" value={<span className="text-base">{s.autoIssue ? 'Issued automatically' : 'Drafts for review'}</span>} /></section>
      {s.lastError && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">Last billing attempt failed: {s.lastError}</p>}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      {canWrite && s.status !== 'CANCELLED' && <div className="flex gap-2">
        <button className={btn2} onClick={() => set(s.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')}>{s.status === 'ACTIVE' ? 'Pause' : 'Resume'}</button>
        <button className={btn2} onClick={() => confirm('Cancel this subscription? No further invoices will be raised.') && set('CANCELLED')}>Cancel subscription</button></div>}
      <h2 className="font-medium">Billed periods</h2>
      <DataTable rows={s.charges} empty="Nothing billed yet" columns={[
        { header: 'Period', cell: (c: any) => `${c.periodStart.slice(0, 10)} to ${c.periodEnd.slice(0, 10)}` }, { header: 'Amount (incl. GST)', cell: (c: any) => inr(c.amountPaise) },
        { header: 'Invoice', cell: (c: any) => (c.invoice ? <Link className="text-indigo-600" href="/books/invoices">{c.invoice.number ?? 'Draft'} · {c.invoice.status}</Link> : 'Deleted in Books') }]} />
    </div>
  );
}
