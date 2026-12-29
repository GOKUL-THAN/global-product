'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, FormModal, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { formatDay, todayISO } from '@/lib/format';

const CATEGORIES = ['TRAVEL', 'MEALS', 'LODGING', 'SUPPLIES', 'SOFTWARE', 'MILEAGE', 'OTHER'];

export default function ExpenseSetup() {
  const me = useMe(); const admin = me.permissions.includes('expense.admin'); const finance = me.permissions.includes('books.admin');
  const policies = useList<any>(() => api('/expense/policies'), []); const advances = useList<any>(() => api('/expense/advances'), []);
  const people = useList<any>(() => (finance ? api('/expense/advance-people') : Promise.resolve([])), [finance]); const accounts = useList<any>(() => (finance ? api('/books/accounts') : Promise.resolve([])), [finance]);
  const [modal, setModal] = useState<'policy' | 'advance' | null>(null);
  const users = (people.data ?? []).map((u: any) => ({ value: u.id, label: u.name }));
  const banks = (accounts.data ?? []).filter((a: any) => a.type === 'ASSET' && ['BANK', 'CASH', null].includes(a.systemKey));
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Expense policies and advances</h1>
      <section className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">Policies</h2>{admin && <button className={btn} onClick={() => setModal('policy')}>Set policy</button>}</div>
        <DataTable rows={policies.data} error={policies.error} empty="No limits set" columns={[{ header: 'Category', cell: (p: any) => p.category }, { header: 'Limit per line', cell: (p: any) => (p.maxPaise === null ? '—' : inr(p.maxPaise)) }, { header: 'Rate per km', cell: (p: any) => (p.ratePaisePerKm === null ? '—' : inr(p.ratePaisePerKm)) }]} /></section>
      <section className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">Advances</h2>{finance && <button className={btn} onClick={() => setModal('advance')}>Record advance</button>}</div>
        <p className="text-xs text-faint">Outstanding advances are deducted automatically from the person’s next reimbursement. This app records payments; it does not move money.</p>
        <DataTable rows={advances.data} error={advances.error} empty="No advances" columns={[{ header: 'Date', cell: (a: any) => formatDay(a.date) }, { header: 'Person', cell: (a: any) => a.person }, { header: 'Amount', cell: (a: any) => inr(a.amountPaise) }, { header: 'Outstanding', cell: (a: any) => inr(a.outstandingPaise) }, { header: 'Note', cell: (a: any) => a.note ?? '—' }]} /></section>
      {modal === 'policy' && <FormModal title="Set policy" onClose={() => setModal(null)} initial={{ category: 'MEALS' }} fields={[{ name: 'category', label: 'Category', type: 'select', required: true, options: CATEGORIES.map((c) => ({ value: c, label: c })) }, { name: 'max', label: 'Limit per line (₹, blank = none)', type: 'number' }, { name: 'rate', label: 'Rate per km (₹, mileage only)', type: 'number' }]}
        onSubmit={async (v) => { await api('/expense/policies', { method: 'PUT', body: JSON.stringify({ category: v.category, maxPaise: v.max ? Math.round(Number(v.max) * 100) : undefined, ratePaisePerKm: v.rate ? Math.round(Number(v.rate) * 100) : undefined }) }); policies.reload(); }} />}
      {modal === 'advance' && <FormModal title="Record advance" submitLabel="Record" onClose={() => setModal(null)} initial={{ date: todayISO() }} fields={[{ name: 'userId', label: 'Person', type: 'select', required: true, options: users }, { name: 'amount', label: 'Amount (₹)', type: 'number', required: true }, { name: 'date', label: 'Date', type: 'date', required: true }, { name: 'paidFromId', label: 'Paid from', type: 'select', required: true, options: banks.map((a: any) => ({ value: a.id, label: `${a.code} ${a.name}` })) }, { name: 'note', label: 'Note' }]}
        onSubmit={async (v) => { await post('/expense/advances', { userId: v.userId, amountPaise: Math.round(Number(v.amount) * 100), date: v.date, paidFromId: v.paidFromId, note: v.note }); advances.reload(); }} />}
    </div>
  );
}
