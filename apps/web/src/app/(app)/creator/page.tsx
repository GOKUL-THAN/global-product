'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, FormModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Apps() {
  const me = useMe(); const list = useList(() => api('/creator/apps'), []); const [open, setOpen] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Creator apps</h1>
        {me.permissions.includes('creator.write') && <button className={btn} onClick={() => setOpen(true)}>New app</button>}</div>
      {list.error && <p role="alert" className="text-sm text-red-600">{list.error}</p>}
      {list.data?.length === 0 && <p className="text-sm text-slate-500">No apps yet. Apps shared with you appear here.</p>}
      <ul className="grid gap-3 md:grid-cols-3">{list.data?.map((a: any) => <li key={a.id}><Link href={`/creator/${a.id}`} className="block rounded-lg bg-white p-4 ring-1 ring-slate-200 hover:ring-indigo-400">
        <span className="font-medium">{a.name}</span><span className="block text-sm text-slate-500">{a.description}</span><span className="block text-xs text-slate-400">{a.tables} tables · {a.level.toLowerCase()} access</span></Link></li>)}</ul>
      {open && <FormModal title="New app" submitLabel="Create" onClose={() => setOpen(false)} onSubmit={async (v) => { await post('/creator/apps', v); list.reload(); }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'description', label: 'Description', type: 'textarea' }]} />}
    </div>
  );
}
