'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inr, useList, ErrorNote } from '@/components/ui';
import { useMe } from '@/lib/me';
import { formatDay, todayISO } from '@/lib/format';

export default function Recurring() {
  const canWrite = useMe().permissions.includes('books.write');
  const list = useList(() => api('/books/recurring'), []);
  const [adding, setAdding] = useState<'invoice' | 'bill' | null>(null); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const refs = useList<any>(async () => {
    if (!adding) return null;
    const [parties, accounts] = await Promise.all([api(`/books/parties?kind=${adding === 'invoice' ? 'CUSTOMER' : 'VENDOR'}&pageSize=100`), api('/books/accounts')]);
    return { parties: parties.items, accounts: accounts.filter((a: any) => a.type === 'EXPENSE' && a.isActive) };
  }, [adding]);
  const run = async (fn: () => Promise<unknown>) => { setErr(''); setMsg(''); try { await fn(); list.reload(); } catch (e) { setErr(errMsg(e)); } };
  const amount = (r: any) => r.template.lines.reduce((n: number, l: any) => n + l.quantity * l.ratePaise, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Recurring invoices and bills</h1>
        {canWrite && <div className="flex flex-wrap gap-2"><button className={btn2} onClick={() => run(async () => { const r = await post('/books/recurring/run'); setMsg(`${r.created} document(s) raised${r.failed ? `, ${r.failed} failed` : ''}`); })}>Run now</button>
          <button className={btn2} onClick={() => setAdding('bill')}>New recurring bill</button><button className={btn} onClick={() => setAdding('invoice')}>New recurring invoice</button></div>}</div>
      {msg && <p role="status" className="text-sm text-success">{msg}</p>}<ErrorNote>{err}</ErrorNote>
      <DataTable rows={list.data} error={list.error} loading empty="Nothing recurring yet" columns={[
        { header: 'Name', cell: (r: any) => <>{r.name}{r.lastError && <div className="text-xs text-danger">{r.lastError}</div>}</> }, { header: 'Type', cell: (r: any) => r.kind }, { header: 'Every', cell: (r: any) => r.interval.toLowerCase() },
        { header: 'Before GST', cell: (r: any) => inr(amount(r)) }, { header: 'Next', cell: (r: any) => (r.status === 'ACTIVE' ? formatDay(r.nextDate) : '—') }, { header: 'Status', cell: (r: any) => r.status },
        { header: '', cell: (r: any) => canWrite && <div className="flex gap-2">{r.status !== 'ENDED' && <button className="text-accent-text" onClick={() => run(() => api(`/books/recurring/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: r.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' }) }))}>{r.status === 'ACTIVE' ? 'Pause' : 'Resume'}</button>}
          <button className="text-danger" onClick={() => confirm('Delete this schedule? Documents already raised stay.') && run(() => api(`/books/recurring/${r.id}`, { method: 'DELETE' }))}>Delete</button></div> }]} />
      {adding && refs.data && <FormModal title={`New recurring ${adding}`} submitLabel="Create" onClose={() => setAdding(null)} initial={{ interval: 'MONTHLY', startDate: todayISO(), quantity: '1', gstRate: '18', dueDays: '15', autoIssue: 'false' }}
        onSubmit={async (v) => { await post('/books/recurring', { kind: adding, name: v.name, partyId: v.partyId, expenseAccountId: v.expenseAccountId, interval: v.interval, startDate: v.startDate, endDate: v.endDate, dueDays: Number(v.dueDays ?? 0), autoIssue: v.autoIssue === 'true',
          lines: [{ description: v.description, quantity: Number(v.quantity), ratePaise: Math.round(Number(v.rate) * 100), gstRate: Number(v.gstRate) }] }); list.reload(); }}
        fields={[{ name: 'name', label: 'Schedule name', required: true }, { name: 'partyId', label: adding === 'invoice' ? 'Customer' : 'Vendor', type: 'select', required: true, options: refs.data.parties.map((p: any) => ({ value: p.id, label: p.name })) },
          ...(adding === 'bill' ? [{ name: 'expenseAccountId', label: 'Expense account', type: 'select' as const, required: true, options: refs.data.accounts.map((a: any) => ({ value: a.id, label: `${a.code} ${a.name}` })) }] : []),
          { name: 'description', label: 'Line description', required: true }, { name: 'quantity', label: 'Quantity', type: 'number', required: true }, { name: 'rate', label: 'Rate (₹)', type: 'number', required: true },
          { name: 'gstRate', label: 'GST %', type: 'select', required: true, options: ['0', '5', '12', '18', '28'].map((g) => ({ value: g, label: g })) },
          { name: 'interval', label: 'Repeats', type: 'select', required: true, options: ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'].map((i) => ({ value: i, label: i.toLowerCase() })) },
          { name: 'startDate', label: 'First date', type: 'date', required: true }, { name: 'endDate', label: 'Last date (optional)', type: 'date' }, { name: 'dueDays', label: 'Days until due', type: 'number' },
          { name: 'autoIssue', label: 'When raised', type: 'select', required: true, options: [{ value: 'false', label: 'Save as draft' }, { value: 'true', label: 'Issue automatically' }] }]} />}
    </div>
  );
}
