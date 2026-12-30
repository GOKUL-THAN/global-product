'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, FormModal, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { Breakdown, StatusBadge } from '@/components/breakdown';
import { thisMonth } from '@/lib/format';

export default function Payroll() {
  const isAdmin = useMe().permissions.includes('people.admin'); const [creating, setCreating] = useState(false);
  const runs = useList(() => (isAdmin ? api('/people/payroll') : Promise.resolve(null)), [creating]); const mine = useList(() => api('/people/payroll/mine'), []);
  return (
    <div className="space-y-6"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Payroll</h1>{isAdmin && <div className="flex flex-wrap items-center gap-3"><Link className="text-sm text-accent-text" href="/people/payroll/components">Pay components</Link><button className={btn} onClick={() => setCreating(true)}>Prepare payroll</button></div>}</div>
      {isAdmin && <section><h2 className="mb-2 font-medium">Payroll runs</h2><DataTable rows={runs.data ?? null} error={runs.error} empty="No payroll runs yet"
        columns={[{ header: 'Month', cell: (r: any) => <Link className="text-accent-text" href={`/people/payroll/${r.id}`}>{r.month}</Link> }, { header: 'Status', cell: (r: any) => <StatusBadge status={r.status} /> }, { header: 'Working days', cell: (r: any) => r.workingDays }, { header: 'Gross', cell: (r: any) => inr(Number(r.totalGrossPaise)) }, { header: 'Net payable', cell: (r: any) => inr(Number(r.totalNetPaise)) }]} /></section>}
      <section><h2 className="mb-2 font-medium">My payslips</h2>{mine.error ? <p className="text-sm text-faint">{mine.error}</p> : <DataTable rows={mine.data?.items ?? null} empty="No finalized payslips yet"
        columns={[{ header: 'Month', cell: (p: any) => <Link className="text-accent-text" href={`/people/payslips/${p.id}`}>{p.run.month}</Link> }, { header: 'Gross', cell: (p: any) => inr(Number(p.grossPaise)) }, { header: 'Loss of pay', cell: (p: any) => `${p.lopHalfDays / 2} day(s)` }, { header: 'Deduction', cell: (p: any) => inr(Number(p.deductionPaise)) }, { header: 'Net pay', cell: (p: any) => inr(Number(p.netPaise)) }, { header: 'Breakdown', cell: (p: any) => <Breakdown lines={p.lines} /> }]} />}</section>
      {creating && <FormModal title="Prepare payroll" submitLabel="Prepare" onClose={() => setCreating(false)} initial={{ month: thisMonth() }} onSubmit={async (v) => { const r = await post('/people/payroll', { month: v.month }); location.assign(`/people/payroll/${r.id}`); }} fields={[{ name: 'month', label: 'Month (YYYY-MM)', required: true }]} />}
    </div>
  );
}
