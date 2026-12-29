'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, FormModal, useList, Empty, ErrorNote, card } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Apps() {
  const me = useMe(); const list = useList(() => api('/creator/apps'), []); const [open, setOpen] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Creator apps</h1>
        {me.permissions.includes('creator.write') && <button className={btn} onClick={() => setOpen(true)}>New app</button>}</div>
      <ErrorNote>{list.error}</ErrorNote>
      {list.data?.length === 0 && <Empty>No apps yet. Apps shared with you appear here.</Empty>}
      <ul className="grid gap-3 md:grid-cols-3">{list.data?.map((a: any) => <li key={a.id}><Link href={`/creator/${a.id}`} className={`${card} block break-words p-4 hover:ring-accent`}>
        <span className="font-medium">{a.name}</span><span className="block text-sm text-faint">{a.description}</span><span className="block text-xs text-faint">{a.tables} tables · {a.level.toLowerCase()} access</span></Link></li>)}</ul>
      {open && <FormModal title="New app" submitLabel="Create" onClose={() => setOpen(false)} onSubmit={async (v) => { await post('/creator/apps', v); list.reload(); }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'description', label: 'Description', type: 'textarea' }]} />}
    </div>
  );
}
