'use client';

import { useState } from 'react';
import PrintButton from '@/app/student/certificates/PrintButton';
import { todayIST } from '@/lib/dates';
import type { Payslip } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

interface Data { manage: boolean; slips: Payslip[]; staff: { id: string; name: string }[] }

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;

export default function PayrollDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/payroll');
  const [form, setForm] = useState({ userId: '', month: todayIST().slice(0, 7), basic: '', allowance: '0', deduction: '0', note: '' });
  const amount = (key: 'basic' | 'allowance' | 'deduction', label: string) => (
    <label>{label}<input type="number" required min="0" step="0.01" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="input-field mt-1 w-32" /></label>
  );

  return (
    <Frame title={data?.manage ? 'Payroll' : 'My Payslips'} subtitle={data?.manage ? 'Record each month’s pay. This does not move any money.' : 'Your monthly pay.'} notice={notice} loading={!data}>
      {data?.manage && (
        <form
          onSubmit={async (e) => { e.preventDefault(); if (await send({ action: 'ADD', ...form, basic: Number(form.basic), allowance: Number(form.allowance), deduction: Number(form.deduction) }, 'Payslip saved.')) setForm({ ...form, userId: '', basic: '' }); }}
          className="card flex flex-wrap items-end gap-2 p-4 text-sm"
        >
          <label>Staff member<select required value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} className="input-field mt-1"><option value="">Choose</option>{data.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>Month<input type="month" required value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} className="input-field mt-1" /></label>
          {amount('basic', 'Basic (₹)')}
          {amount('allowance', 'Allowance (₹)')}
          {amount('deduction', 'Deductions (₹)')}
          <label className="min-w-[160px] flex-1">Note<input maxLength={300} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="input-field mt-1 w-full" /></label>
          <button disabled={busy} className="btn-primary px-4 py-2 text-sm">Save payslip</button>
        </form>
      )}
      {!data?.slips.length ? <Empty>No payslips yet.</Empty> : data.slips.map((s) => (
        <details key={s.id} className="card p-4 text-sm">
          <summary className="cursor-pointer font-bold text-gray-900">{s.month} · {s.name} · {rupees(s.netPaise)}</summary>
          <dl className="mt-2 grid max-w-sm grid-cols-2 gap-1">
            <dt>Basic</dt><dd>{rupees(s.basicPaise)}</dd>
            <dt>Allowance</dt><dd>{rupees(s.allowancePaise)}</dd>
            <dt>Deductions</dt><dd>{rupees(s.deductionPaise)}</dd>
            <dt className="font-bold">Net pay</dt><dd className="font-bold">{rupees(s.netPaise)}</dd>
          </dl>
          {s.note && <p className="mt-1 text-gray-600">{s.note}</p>}
          <div className="mt-2 flex gap-3">
            <PrintButton />
            {data.manage && <button type="button" onClick={() => window.confirm('Delete this payslip?') && send({ action: 'DELETE', id: s.id }, 'Deleted.')} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>}
          </div>
        </details>
      ))}
    </Frame>
  );
}
