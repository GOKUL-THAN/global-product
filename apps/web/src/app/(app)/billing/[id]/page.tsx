'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn2, DataTable, errMsg, inr, Kpi, useList, Badge, ErrorNote, Loading } from '@/components/ui';
import { useMe } from '@/lib/me';
import { formatDay, formatDate } from '@/lib/format';

export default function SubscriptionDetail() {
  const { id } = useParams<{ id: string }>(); const canWrite = useMe().permissions.includes('billing.write'); const [err, setErr] = useState(''); const [link, setLink] = useState('');
  const { data: s, error, reload } = useList(() => api(`/billing/subscriptions/${id}`), [id]);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!s) return <Loading />;
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(errMsg(e)); } };
  const set = async (status: string) => { setErr(''); try { await api(`/billing/subscriptions/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <Link href="/billing" className="text-sm text-accent-text">← Subscriptions</Link>
      <h1 className="text-2xl font-semibold">{s.code} · {s.customer} <Badge tone={s.status === 'ACTIVE' ? 'success' : s.status === 'PAUSED' ? 'warn' : s.status === 'CANCELLED' ? 'danger' : 'neutral'}>{s.status}</Badge></h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4"><Kpi label="Plan" value={<span className="text-base">{s.plan.name}</span>} /><Kpi label={`Per ${s.plan.interval.toLowerCase()} period, before GST`} value={inr(s.ratePaise * s.quantity)} /><Kpi label="Next billing" value={<span className="text-base">{s.status === 'ACTIVE' ? formatDay(s.nextBillingDate) : '—'}</span>} /><Kpi label="Invoices" value={<span className="text-base">{s.autoIssue ? 'Issued automatically' : 'Drafts for review'}</span>} /></section>
      {s.lastError && <p role="alert" className="rounded bg-danger-soft p-2 text-sm text-danger">Last billing attempt failed: {s.lastError}</p>}
      <ErrorNote>{err}</ErrorNote>
      {canWrite && s.status !== 'CANCELLED' && <div className="flex flex-wrap gap-2">
        <button className={btn2} onClick={() => set(s.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')}>{s.status === 'ACTIVE' ? 'Pause' : 'Resume'}</button>
        <button className={btn2} onClick={() => confirm('Cancel this subscription? No further invoices will be raised.') && set('CANCELLED')}>Cancel subscription</button></div>}
      {s.cancelRequestedAt && s.status !== 'CANCELLED' && <p role="alert" className="rounded bg-warn-soft p-2 text-sm text-warn">The customer asked to cancel on {formatDate(s.cancelRequestedAt)}.</p>}
      {s.adjustmentPaise !== 0 && <p className="text-sm">Next invoice adjustment: {inr(s.adjustmentPaise)}</p>}
      {canWrite && s.status !== 'CANCELLED' && <div className="flex flex-wrap gap-2">
        <button className={btn2} onClick={() => { const q = Number(prompt('New quantity (the unused part of this period is prorated)', String(s.quantity))); if (q >= 1) act(() => api(`/billing/subscriptions/${id}`, { method: 'PATCH', body: JSON.stringify({ quantity: q, prorate: true }) })); }}>Change quantity</button>
        {s.plan.usagePricePaise > 0 && <button className={btn2} onClick={() => { const q = Number(prompt(`Units of ${s.plan.usageUnit ?? 'usage'} to add to the next invoice`)); if (q >= 1) act(async () => { await post(`/billing/subscriptions/${id}/usage`, { quantity: q }); setLink(`${q} recorded; it will be on the next invoice.`); }); }}>Record usage</button>}
        <button className={btn2} onClick={() => act(async () => { const r = await post(`/billing/subscriptions/${id}/portal-link`); setLink(`${location.origin}/subscription/${r.token}`); })}>Create customer link</button></div>}
      {link && <p role="status" className="break-all text-sm">{link}</p>}
      <h2 className="font-medium">Billed periods</h2>
      <DataTable rows={s.charges} empty="Nothing billed yet" columns={[
        { header: 'Period', cell: (c: any) => `${formatDay(c.periodStart)} to ${formatDay(c.periodEnd)}` }, { header: 'Amount (incl. GST)', cell: (c: any) => inr(c.amountPaise) },
        { header: 'Invoice', cell: (c: any) => (c.invoice ? <Link className="text-accent-text" href="/books/invoices">{c.invoice.number ?? 'Draft'} · {c.invoice.status}</Link> : 'Deleted in Books') }]} />
    </div>
  );
}
