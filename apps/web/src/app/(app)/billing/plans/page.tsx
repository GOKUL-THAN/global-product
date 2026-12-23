'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Plans() {
  const admin = useMe().permissions.includes('billing.admin'); const [adding, setAdding] = useState(false); const [err, setErr] = useState('');
  const list = useList(() => api('/billing/plans'), []);
  return (
    <div className="space-y-4">
      <Link href="/billing" className="text-sm text-indigo-600">← Subscriptions</Link>
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Plans</h1>{admin && <button className={btn} onClick={() => setAdding(true)}>New plan</button>}</div>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <DataTable rows={list.data} error={list.error} loading empty="No plans yet" columns={[
        { header: 'Code', cell: (p: any) => p.code }, { header: 'Name', cell: (p: any) => p.name }, { header: 'Price', cell: (p: any) => inr(p.amountPaise) }, { header: 'GST', cell: (p: any) => `${p.gstRate}%` }, { header: 'Every', cell: (p: any) => p.interval.toLowerCase() }, { header: 'Trial', cell: (p: any) => (p.trialDays ? `${p.trialDays} days` : '—') },
        { header: 'Offered', cell: (p: any) => <input type="checkbox" aria-label={`${p.code} offered`} disabled={!admin} checked={p.isActive} onChange={async (e) => { setErr(''); try { await api(`/billing/plans/${p.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: e.target.checked }) }); list.reload(); } catch (x) { setErr(errMsg(x)); } }} /> }]} />
      {adding && <FormModal title="New plan" submitLabel="Create" onClose={() => setAdding(false)} initial={{ gstRate: '18', interval: 'MONTHLY', trialDays: '0' }}
        onSubmit={async (v) => { await post('/billing/plans', { code: v.code.toUpperCase(), name: v.name, amountPaise: Math.round(Number(v.amount) * 100), gstRate: Number(v.gstRate), hsnSac: v.hsnSac, interval: v.interval, trialDays: Number(v.trialDays ?? 0) }); list.reload(); }}
        fields={[{ name: 'code', label: 'Code', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'amount', label: 'Price before GST (₹)', type: 'number', required: true },
          { name: 'gstRate', label: 'GST rate', type: 'select', required: true, options: ['0', '5', '12', '18', '28'].map((r) => ({ value: r, label: `${r}%` })) }, { name: 'hsnSac', label: 'HSN / SAC' },
          { name: 'interval', label: 'Billed', type: 'select', required: true, options: ['MONTHLY', 'QUARTERLY', 'YEARLY'].map((i) => ({ value: i, label: i.toLowerCase() })) }, { name: 'trialDays', label: 'Trial days', type: 'number' }]} />}
    </div>
  );
}
