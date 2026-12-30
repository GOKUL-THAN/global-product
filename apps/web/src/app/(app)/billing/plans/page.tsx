'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, inr, useList, ErrorNote } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Plans() {
  const admin = useMe().permissions.includes('billing.admin'); const [adding, setAdding] = useState(false); const [err, setErr] = useState(''); const [repricing, setRepricing] = useState<any>(null);
  const list = useList(() => api('/billing/plans'), []);
  return (
    <div className="space-y-4">
      <Link href="/billing" className="text-sm text-accent-text">← Subscriptions</Link>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Plans</h1>{admin && <button className={btn} onClick={() => setAdding(true)}>New plan</button>}</div>
      <ErrorNote>{err}</ErrorNote>
      <DataTable rows={list.data} error={list.error} loading empty="No plans yet" columns={[
        { header: 'Code', cell: (p: any) => p.code }, { header: 'Name', cell: (p: any) => p.name }, { header: 'Price', cell: (p: any) => inr(p.amountPaise) }, { header: 'GST', cell: (p: any) => `${p.gstRate}%` }, { header: 'Every', cell: (p: any) => p.interval.toLowerCase() }, { header: 'Trial', cell: (p: any) => (p.trialDays ? `${p.trialDays} days` : '—') },
        { header: '', cell: (p: any) => admin && <button className="text-accent-text" onClick={() => setRepricing(p)}>Change price</button> },
        { header: 'Offered', cell: (p: any) => <input type="checkbox" aria-label={`${p.code} offered`} disabled={!admin} checked={p.isActive} onChange={async (e) => { setErr(''); try { await api(`/billing/plans/${p.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: e.target.checked }) }); list.reload(); } catch (x) { setErr(errMsg(x)); } }} /> }]} />
      {adding && <FormModal title="New plan" submitLabel="Create" onClose={() => setAdding(false)} initial={{ gstRate: '18', interval: 'MONTHLY', trialDays: '0' }}
        onSubmit={async (v) => { await post('/billing/plans', { usageUnit: v.usageUnit, usagePricePaise: v.usagePrice ? Math.round(Number(v.usagePrice) * 100) : undefined, code: v.code.toUpperCase(), name: v.name, amountPaise: Math.round(Number(v.amount) * 100), gstRate: Number(v.gstRate), hsnSac: v.hsnSac, interval: v.interval, trialDays: Number(v.trialDays ?? 0) }); list.reload(); }}
        fields={[{ name: 'code', label: 'Code', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'amount', label: 'Price before GST (₹)', type: 'number', required: true },
          { name: 'gstRate', label: 'GST rate', type: 'select', required: true, options: ['0', '5', '12', '18', '28'].map((r) => ({ value: r, label: `${r}%` })) }, { name: 'hsnSac', label: 'HSN / SAC' },
          { name: 'interval', label: 'Billed', type: 'select', required: true, options: ['MONTHLY', 'QUARTERLY', 'YEARLY'].map((i) => ({ value: i, label: i.toLowerCase() })) }, { name: 'trialDays', label: 'Trial days', type: 'number' }, { name: 'usageUnit', label: 'Metered unit (optional, e.g. GB)' }, { name: 'usagePrice', label: 'Price per metered unit (₹)', type: 'number' }]} />}
      {repricing && <FormModal title={`New price for ${repricing.name}`} onClose={() => setRepricing(null)} initial={{ amount: String(Number(repricing.amountPaise) / 100), existing: 'no' }}
        fields={[{ name: 'amount', label: 'Price before GST (₹)', type: 'number', required: true }, { name: 'existing', label: 'Current subscribers', type: 'select', required: true, options: [{ value: 'no', label: 'Keep their price' }, { value: 'yes', label: 'Move those on the old list price to the new one' }] }]}
        onSubmit={async (v) => { await api(`/billing/plans/${repricing.id}`, { method: 'PATCH', body: JSON.stringify({ amountPaise: Math.round(Number(v.amount) * 100), applyToExisting: v.existing === 'yes' }) }); list.reload(); }} />}
      <Coupons admin={admin} />
    </div>
  );
}

function Coupons({ admin }: { admin: boolean }) {
  const list = useList(() => api('/billing/coupons'), []); const [adding, setAdding] = useState(false);
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">Coupons</h2>{admin && <button className={btn} onClick={() => setAdding(true)}>New coupon</button>}</div>
      <DataTable rows={list.data} error={list.error} loading empty="No coupons" columns={[{ header: 'Code', cell: (c: any) => c.code }, { header: 'Discount', cell: (c: any) => (c.percent ? `${c.percent}%` : inr(c.amountPaise)) }, { header: 'Periods', cell: (c: any) => c.cycles ?? 'every period' }]} />
      {adding && <FormModal title="New coupon" submitLabel="Create" onClose={() => setAdding(false)}
        onSubmit={async (v) => { await post('/billing/coupons', { code: v.code.toUpperCase(), percent: v.percent ? Number(v.percent) : undefined, amountPaise: v.amount ? Math.round(Number(v.amount) * 100) : undefined, cycles: v.cycles ? Number(v.cycles) : undefined }); list.reload(); }}
        fields={[{ name: 'code', label: 'Code', required: true }, { name: 'percent', label: 'Percent off', type: 'number' }, { name: 'amount', label: 'or amount off (₹)', type: 'number' }, { name: 'cycles', label: 'Number of periods (blank = every period)', type: 'number' }]} />}
    </section>
  );
}
