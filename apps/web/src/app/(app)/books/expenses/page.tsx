'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, FormModal, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { formatDay, todayISO } from '@/lib/format';

export default function Expenses() {
  const canWrite = useMe().permissions.includes('books.write');
  const [page, setPage] = useState(1); const [creating, setCreating] = useState(false);
  const { data, error, reload } = useList(() => api(`/books/expenses?page=${page}&pageSize=20`), [page]);
  const accounts = useList(() => api('/books/accounts'), []);
  const acc = accounts.data ?? [];
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Expenses</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New expense</button>}</div>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={20} onPage={setPage}
        columns={[{ header: 'Date', cell: (e: any) => formatDay(e.date) }, { header: 'Description', cell: (e: any) => e.description }, { header: 'Account', cell: (e: any) => acc.find((a: any) => a.id === e.expenseAccountId)?.name ?? '—' }, { header: 'Amount', cell: (e: any) => inr(e.amountPaise) }]} />
      {creating && <FormModal title="New expense" onClose={() => setCreating(false)} initial={{ date: todayISO() }}
        onSubmit={async (v) => { await post('/books/expenses', { date: v.date, description: v.description, expenseAccountId: v.expenseAccountId, paidFromId: v.paidFromId, amountPaise: Math.round(Number(v.amount) * 100) }); reload(); }}
        fields={[{ name: 'date', label: 'Date', type: 'date', required: true }, { name: 'description', label: 'Description', required: true }, { name: 'amount', label: 'Amount (₹)', type: 'number', required: true },
          { name: 'expenseAccountId', label: 'Expense account', type: 'select', required: true, options: acc.filter((a: any) => a.type === 'EXPENSE' && a.isActive).map((a: any) => ({ value: a.id, label: `${a.code} ${a.name}` })) },
          { name: 'paidFromId', label: 'Paid from', type: 'select', required: true, options: acc.filter((a: any) => a.type === 'ASSET' && ['BANK', 'CASH', null].includes(a.systemKey) && a.isActive).map((a: any) => ({ value: a.id, label: `${a.code} ${a.name}` })) }]} />}
    </div>
  );
}
