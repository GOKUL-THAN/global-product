'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, inr, useList } from '@/components/ui';

const CALC: Record<string, string> = { FIXED: 'Fixed amount (₹)', PERCENT_GROSS: '% of salary', PERCENT_BASIC: '% of BASIC' };

export default function Components() {
  const list = useList(() => api('/people/payroll/components'), []); const [adding, setAdding] = useState(false); const [err, setErr] = useState('');
  return (
    <div className="space-y-4">
      <Link href="/people/payroll" className="text-sm text-indigo-600">← Payroll</Link>
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Pay components</h1><button className={btn} onClick={() => setAdding(true)}>Add component</button></div>
      <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">No statutory rates are built in. Confirm every rate and ceiling (PF, ESI, professional tax, TDS) with a qualified payroll adviser before you finalize a run. Changes apply when a draft run is recalculated.</p>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <DataTable rows={list.data} error={list.error} loading empty="No components: payslips show the whole salary with no deductions" columns={[
        { header: 'Code', cell: (c: any) => c.code }, { header: 'Name', cell: (c: any) => c.name }, { header: 'Type', cell: (c: any) => c.kind }, { header: 'Calculation', cell: (c: any) => CALC[c.calc] },
        { header: 'Value', cell: (c: any) => (c.calc === 'FIXED' ? inr(c.value) : `${c.value / 100}%`) }, { header: 'Wage ceiling', cell: (c: any) => (c.wageCeilingPaise === null ? '—' : inr(c.wageCeilingPaise)) },
        { header: 'Active', cell: (c: any) => <input type="checkbox" aria-label={`${c.code} active`} checked={c.isActive} onChange={async (e) => { setErr(''); try { await api(`/people/payroll/components/${c.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: e.target.checked }) }); list.reload(); } catch (x) { setErr(errMsg(x)); } }} /> }]} />
      {adding && <FormModal title="Add component" submitLabel="Add" onClose={() => setAdding(false)} initial={{ kind: 'EARNING', calc: 'PERCENT_GROSS' }}
        onSubmit={async (v) => { await post('/people/payroll/components', { code: v.code.toUpperCase(), name: v.name, kind: v.kind, calc: v.calc, value: Math.round(Number(v.value) * 100), wageCeilingPaise: v.ceiling ? Math.round(Number(v.ceiling) * 100) : undefined }); list.reload(); }}
        fields={[{ name: 'code', label: 'Code (e.g. BASIC)', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'kind', label: 'Type', type: 'select', required: true, options: [{ value: 'EARNING', label: 'Earning' }, { value: 'DEDUCTION', label: 'Deduction' }] },
          { name: 'calc', label: 'Calculation', type: 'select', required: true, options: Object.entries(CALC).map(([value, label]) => ({ value, label })) }, { name: 'value', label: 'Value (₹ or %)', type: 'number', required: true }, { name: 'ceiling', label: 'Wage ceiling for percentages (₹)', type: 'number' }]} />}
    </div>
  );
}
