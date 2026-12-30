'use client';

import { useState } from 'react';
import { formatDate, todayIST } from '@/lib/dates';
import { EXPENSE_CATEGORIES, type Expense } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

interface Data { expenses: Expense[]; months: { month: string; income: number; expense: number; net: number }[]; overdue: { count: number; paise: number } }

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;

export default function FinanceDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/finance');
  const [form, setForm] = useState({ date: todayIST(), category: EXPENSE_CATEGORIES[0], amount: '', note: '' });

  return (
    <Frame title="Finance" subtitle="Fees collected, money spent and overdue fees." notice={notice} loading={!data}>
      {data && (
        <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
          <p className="flex-1 font-semibold text-gray-900">{data.overdue.count} overdue invoices · {rupees(data.overdue.paise)}</p>
          <button type="button" disabled={busy || !data.overdue.count} onClick={() => window.confirm('Send an in-app reminder to everyone with an overdue invoice, and their parents?') && send({ action: 'REMIND' }, 'Reminders sent.')} className="btn-primary px-4 py-2 text-xs disabled:opacity-40">Send reminders</button>
        </div>
      )}

      {data && data.months.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-100 text-left text-xs uppercase text-gray-500">{['Month', 'Fees collected', 'Spent', 'Balance'].map((h) => <th key={h} className="px-4 py-2">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-gray-100">
              {data.months.map((m) => (
                <tr key={m.month}><td className="px-4 py-2">{m.month}</td><td className="px-4 py-2">{rupees(m.income)}</td><td className="px-4 py-2">{rupees(m.expense)}</td><td className={`px-4 py-2 font-bold ${m.net < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{rupees(m.net)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form onSubmit={async (e) => { e.preventDefault(); if (await send({ action: 'ADD', ...form, amount: Number(form.amount) }, 'Expense added.')) setForm({ ...form, amount: '', note: '' }); }} className="card flex flex-wrap items-end gap-2 p-4 text-sm">
        <label>Date<input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="input-field mt-1" /></label>
        <label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input-field mt-1">{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Amount (₹)<input type="number" required min="1" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="input-field mt-1 w-32" /></label>
        <label className="min-w-[160px] flex-1">Note<input maxLength={300} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="input-field mt-1 w-full" /></label>
        <button disabled={busy} className="btn-primary px-4 py-2 text-sm">Add expense</button>
      </form>

      {!data?.expenses.length ? <Empty>No expenses recorded.</Empty> : (
        <ul className="card divide-y divide-gray-100 text-sm">
          {data.expenses.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
              <span className="text-xs text-gray-500">{formatDate(`${e.date}T12:00:00+05:30`)}</span>
              <span className="flex-1">{e.category}{e.note && ` — ${e.note}`}</span>
              <b>{rupees(e.amountPaise)}</b>
              <button type="button" onClick={() => window.confirm('Delete this expense?') && send({ action: 'DELETE', id: e.id }, 'Deleted.')} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>
            </li>
          ))}
        </ul>
      )}
    </Frame>
  );
}
