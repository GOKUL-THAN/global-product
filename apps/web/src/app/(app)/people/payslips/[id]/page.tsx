'use client';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { btn, inr, useList, card, ErrorNote, Loading } from '@/components/ui';
import { Breakdown } from '@/components/breakdown';

export default function Payslip() {
  const { id } = useParams<{ id: string }>(); const { data: p, error } = useList<any>(() => api(`/people/payslips/${id}`), [id]);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!p) return <Loading />;
  const row = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-4 border-b py-1"><dt className="text-faint">{k}</dt><dd className="min-w-0 break-words text-right">{v}</dd></div>;
  return (
    <div className={`${card} max-w-xl space-y-4 p-6`}>
      <div><h1 className="text-xl font-semibold">{p.organization}</h1><p className="text-sm text-muted">Payslip for {p.month}{p.status !== 'FINALIZED' && ' (draft)'}</p></div>
      <dl className="text-sm">{row('Employee', `${p.employee.name} (${p.employee.code})`)}{p.employee.designation && row('Designation', p.employee.designation)}{p.employee.bankAccount && row('Bank account', p.employee.bankAccount)}{row('Working days', p.workingDays)}{row('Loss of pay', `${p.lopHalfDays / 2} day(s)`)}
        {row('Gross', inr(Number(p.grossPaise)))}{row('Deductions', inr(Number(p.deductionPaise)))}{row('Net pay', <b>{inr(Number(p.netPaise))}</b>)}{Number(p.employerPaise) > 0 && row('Employer contributions (not deducted)', inr(Number(p.employerPaise)))}</dl>
      <Breakdown lines={p.lines} />
      <button className={btn + ' print:hidden'} onClick={() => window.print()}>Print or save as PDF</button>
    </div>
  );
}
