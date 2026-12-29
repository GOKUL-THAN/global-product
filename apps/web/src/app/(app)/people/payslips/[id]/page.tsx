'use client';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { btn, inr, useList } from '@/components/ui';
import { Breakdown } from '@/components/breakdown';

export default function Payslip() {
  const { id } = useParams<{ id: string }>(); const { data: p, error } = useList<any>(() => api(`/people/payslips/${id}`), [id]);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!p) return <p className="text-slate-500">Loading…</p>;
  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between border-b py-1"><dt className="text-slate-500">{k}</dt><dd>{v}</dd></div>;
  return (
    <div className="max-w-xl space-y-4 rounded-lg bg-white p-6 ring-1 ring-slate-200">
      <div><h1 className="text-xl font-semibold">{p.organization}</h1><p className="text-sm text-slate-600">Payslip for {p.month}{p.status !== 'FINALIZED' && ' (draft)'}</p></div>
      <dl className="text-sm">{row('Employee', `${p.employee.name} (${p.employee.code})`)}{p.employee.designation && row('Designation', p.employee.designation)}{p.employee.bankAccount && row('Bank account', p.employee.bankAccount)}{row('Working days', p.workingDays)}{row('Loss of pay', `${p.lopHalfDays / 2} day(s)`)}
        {row('Gross', inr(Number(p.grossPaise)))}{row('Deductions', inr(Number(p.deductionPaise)))}{row('Net pay', <b>{inr(Number(p.netPaise))}</b>)}{Number(p.employerPaise) > 0 && row('Employer contributions (not deducted)', inr(Number(p.employerPaise)))}</dl>
      <Breakdown lines={p.lines} />
      <button className={btn + ' print:hidden'} onClick={() => window.print()}>Print or save as PDF</button>
    </div>
  );
}
