'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Accounts() {
  const canAdmin = useMe().permissions.includes('books.admin');
  const { data, error, reload } = useList(() => api('/books/accounts'), []); const [creating, setCreating] = useState(false); const [msg, setMsg] = useState('');
  return (
    <div className="space-y-4"><div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Chart of accounts</h1>{canAdmin && <button className={btn} onClick={() => setCreating(true)}>New account</button>}</div>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <DataTable rows={data ?? null} error={error} columns={[{ header: 'Code', cell: (a: any) => a.code }, { header: 'Name', cell: (a: any) => a.name }, { header: 'Type', cell: (a: any) => a.type }, { header: 'Status', cell: (a: any) => (a.isActive ? 'Active' : 'Inactive') },
        { header: '', cell: (a: any) => canAdmin && !a.systemKey && <button className="text-indigo-600" onClick={async () => { try { await api(`/books/accounts/${a.id}`, { method: 'PATCH', body: JSON.stringify({ active: String(!a.isActive) }) }); reload(); } catch (e) { setMsg(errMsg(e)); } }}>{a.isActive ? 'Deactivate' : 'Activate'}</button> }]} />
      {creating && <FormModal title="New account" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/books/accounts', v); reload(); }}
        fields={[{ name: 'code', label: 'Code (3-8 digits)', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'type', label: 'Type', type: 'select', required: true, options: ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'].map((t) => ({ value: t, label: t })) }]} />}
    </div>
  );
}
