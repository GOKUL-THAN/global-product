'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { Breakdown } from '@/components/breakdown';
import { btn, DataTable, errMsg, inr, Kpi, useList } from '@/components/ui';

export default function PayrollRun() {
  const { id } = useParams<{ id: string }>(); const { data: r, error, reload } = useList(() => api(`/people/payroll/${id}`), [id]); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!r) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-4"><Link href="/people/payroll" className="text-sm text-indigo-600">← Payroll</Link>
      <h1 className="text-2xl font-semibold">Payroll {r.month} <span className="text-base font-normal text-slate-500">{r.status}</span></h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4"><Kpi label="Working days" value={r.workingDays} /><Kpi label="Gross" value={inr(Number(r.totalGrossPaise))} /><Kpi label="Component deductions" value={inr(Number(r.totalDeductionsPaise))} /><Kpi label="Net payable" value={inr(Number(r.totalNetPaise))} /></section>
      <DataTable rows={r.payslips} columns={[{ header: 'Code', cell: (p: any) => <Link className="text-indigo-600" href={`/people/payslips/${p.id}`}>{p.employee?.code}</Link> }, { header: 'Employee', cell: (p: any) => p.employee?.fullName }, { header: 'Gross', cell: (p: any) => inr(Number(p.grossPaise)) }, { header: 'Loss of pay', cell: (p: any) => `${p.lopHalfDays / 2} day(s)` }, { header: 'Deduction', cell: (p: any) => inr(Number(p.deductionPaise)) }, { header: 'Net', cell: (p: any) => inr(Number(p.netPaise)) }, { header: 'Breakdown', cell: (p: any) => <Breakdown lines={p.lines} /> }]} />
      {r.status === 'FINALIZED' && <button className="mr-2 rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50" onClick={async () => { const reason = prompt('Why is this payroll being reversed? The salary journal will be reversed too.'); if (!reason) return; setErr(''); try { await post(`/people/payroll/${id}/reverse`, { reason }); setMsg('Payroll reversed to draft'); reload(); } catch (e) { setErr(errMsg(e)); } }}>Reverse</button>}
      {r.status === 'FINALIZED' && <button className={btn} onClick={async () => { setErr(''); try { await downloadFile(`/people/payroll-payout/${id}`, `salary-${r.month}.csv`); } catch { setErr('Could not create the bank file. Check that every employee has bank details.'); } }}>Download bank payout file</button>}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}{msg && <p role="status" className="text-sm text-green-700">{msg}</p>}
      {r.status === 'DRAFT' ? <div className="space-x-2"><button className={btn} onClick={async () => { setErr(''); try { await post('/people/payroll', { month: r.month }); setMsg('Recalculated from current attendance and leave'); reload(); } catch (e) { setErr(errMsg(e)); } }}>Recalculate</button>
        <button className={btn} onClick={async () => { setErr(''); try { await post(`/people/payroll/${id}/finalize`); setMsg('Payroll finalized. The salary expense journal will appear in Books shortly.'); reload(); } catch (e) { setErr(errMsg(e)); } }}>Finalize payroll</button></div> : <p className="text-sm text-slate-600">Finalized runs are locked. Salary cost is journaled in Books (Payroll Expense / Salaries Payable). Configured deductions are held in Payroll Deductions Payable. This app does not pay anyone or file statutory returns.</p>}
    </div>
  );
}
