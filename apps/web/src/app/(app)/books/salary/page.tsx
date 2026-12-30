'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { DataTable, FormModal, inr, useList } from '@/components/ui';
import { todayISO, formatDay } from '@/lib/format';

export default function SalaryPayments() {
  const [run, setRun] = useState<any>(null); const { data, error, reload } = useList(() => api('/books/salary-payments'), []); const accts = useList(() => api('/books/accounts'), []);
  const banks = (accts.data ?? []).filter((a: any) => a.type === 'ASSET' && ['BANK', 'CASH'].includes(a.systemKey ?? '') || (a.type === 'ASSET' && !a.systemKey));
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Salary payments</h1>
      <p className="text-sm text-muted">Pay finalized payroll runs from a bank or cash account. This books the payment in Books (clears Salaries Payable); it does not transfer money.</p>
      <DataTable rows={data ?? null} error={error} empty="No finalized payroll runs"
        columns={[{ header: 'Month', cell: (r: any) => r.month }, { header: 'Net pay', cell: (r: any) => inr(r.netPaise) }, { header: 'Journal in Books', cell: (r: any) => (r.journalPosted ? 'Posted' : 'Pending…') }, { header: 'Payment', cell: (r: any) => (r.payment ? `Paid ${formatDay(r.payment.date)}${r.payment.reference ? ` · ${r.payment.reference}` : ''}` : 'Unpaid') },
          { header: '', cell: (r: any) => !r.payment && r.journalPosted && <button className="text-accent-text" onClick={() => setRun(r)}>Record payment</button> }]} />
      {run && <FormModal title={`Pay salaries ${run.month}`} submitLabel="Record payment" onClose={() => setRun(null)} initial={{ date: todayISO() }} onSubmit={async (v) => { await post('/books/salary-payments', { runId: run.runId, accountId: v.accountId, date: v.date, reference: v.reference }); reload(); }}
        fields={[{ name: 'accountId', label: 'Paid from', type: 'select', required: true, options: banks.map((a: any) => ({ value: a.id, label: `${a.code} ${a.name}` })) }, { name: 'date', label: 'Payment date', type: 'date', required: true }, { name: 'reference', label: 'Reference (UTR / cheque no.)' }]} />}
    </div>
  );
}
