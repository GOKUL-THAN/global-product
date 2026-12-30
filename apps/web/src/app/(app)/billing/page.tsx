'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inr, Kpi, useList, ErrorNote } from '@/components/ui';
import { useMe } from '@/lib/me';
import { todayISO, formatDay } from '@/lib/format';

export default function Subscriptions() {
  const me = useMe(); const canWrite = me.permissions.includes('billing.write'); const admin = me.permissions.includes('billing.admin');
  const canIssue = me.permissions.includes('books.write') && me.products.some((p) => p.key === 'books');
  const [creating, setCreating] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const subs = useList(() => api('/billing/subscriptions'), []); const report = useList(() => api('/billing/report'), [subs.data]);
  const options = useList<any[][]>(async () => (canWrite ? Promise.all([api('/billing/customers'), api('/billing/plans')]) : [[], []]), [creating]);
  const [customers, plans] = options.data ?? [[], []];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Subscriptions</h1>
        <div className="flex flex-wrap items-center gap-2"><Link className="text-sm text-accent-text" href="/billing/plans">Plans</Link>
          {admin && <button className={btn2} onClick={async () => { setErr(''); setMsg(''); try { const r = await post('/billing/run'); setMsg(`${r.invoices} invoice(s) raised${r.failed ? `, ${r.failed} subscription(s) failed` : ''}`); subs.reload(); } catch (e) { setErr(errMsg(e)); } }}>Run billing now</button>}
          {canWrite && <button className={btn} onClick={() => setCreating(true)}>New subscription</button>}</div></div>
      {report.data && <section className="grid grid-cols-2 gap-4 md:grid-cols-4"><Kpi label="Monthly recurring revenue (before GST)" value={inr(report.data.mrrPaise)} /><Kpi label="Active" value={report.data.active} /><Kpi label="In trial" value={report.data.inTrial} /><Kpi label="Paused" value={report.data.paused} /></section>}
      {msg && <p role="status" className="text-sm text-success">{msg}</p>}<ErrorNote>{err}</ErrorNote>
      <DataTable rows={subs.data} error={subs.error} loading empty="No subscriptions yet" columns={[
        { header: 'Code', cell: (s: any) => <Link className="text-accent-text" href={`/billing/${s.id}`}>{s.code}</Link> }, { header: 'Customer', cell: (s: any) => s.customer }, { header: 'Plan', cell: (s: any) => s.plan.name }, { header: 'Qty', cell: (s: any) => s.quantity },
        { header: 'Price (before GST)', cell: (s: any) => inr(s.ratePaise * s.quantity) }, { header: 'Status', cell: (s: any) => (s.lastError ? `${s.status} · billing failed` : s.status) }, { header: 'Next billing', cell: (s: any) => (s.status === 'ACTIVE' ? formatDay(s.nextBillingDate) : '—') }]} />
      {creating && <FormModal title="New subscription" submitLabel="Subscribe" onClose={() => setCreating(false)} initial={{ startDate: todayISO(), quantity: '1', autoIssue: 'false' }}
        onSubmit={async (v) => { await post('/billing/subscriptions', { customerId: v.customerId, planId: v.planId, quantity: Number(v.quantity), startDate: v.startDate, autoIssue: v.autoIssue === 'true', couponCode: v.couponCode?.toUpperCase() }); subs.reload(); }}
        fields={[{ name: 'customerId', label: 'Customer (from Books)', type: 'select', required: true, options: customers.map((c: any) => ({ value: c.id, label: c.name })) },
          { name: 'planId', label: 'Plan', type: 'select', required: true, options: plans.filter((p: any) => p.isActive).map((p: any) => ({ value: p.id, label: `${p.name} · ${inr(p.amountPaise)} ${p.interval.toLowerCase()}` })) },
          { name: 'quantity', label: 'Quantity', type: 'number', required: true }, { name: 'couponCode', label: 'Coupon code (optional)' }, { name: 'startDate', label: 'Start date', type: 'date', required: true },
          { name: 'autoIssue', label: 'Invoices', type: 'select', required: true, options: [{ value: 'false', label: 'Create as drafts for review' }, ...(canIssue ? [{ value: 'true', label: 'Issue automatically' }] : [])] }]} />}
    </div>
  );
}
