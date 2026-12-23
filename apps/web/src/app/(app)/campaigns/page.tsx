'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

const STATUSES = ['DRAFT', 'SCHEDULED', 'SENDING', 'COMPLETED', 'PAUSED', 'CANCELLED'];
export default function Campaigns() {
  const me = useMe(); const canWrite = me.permissions.includes('campaigns.write');
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false); const [msg, setMsg] = useState('');
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); reload(); } catch (e) { setMsg(errMsg(e)); } };
  const onDelete = (id: string) => act(() => api(`/campaigns/${id}`, { method: 'DELETE' }), 'Campaign deleted');
  const { data, error, reload } = useList(() => api(`/campaigns?page=${page}&pageSize=15&q=${encodeURIComponent(q)}&status=${status}`), [q, status, page]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Campaigns</h1>
        <div className="flex gap-2">{canWrite && <button className={btn} onClick={() => setCreating(true)}>New campaign</button>}</div></div>
      <div className="flex gap-2"><input aria-label="Search campaigns" placeholder="Search name, subject" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
        <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={inputCls + ' max-w-[10rem]'}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
      {msg && <p role="status" className="text-sm text-slate-700">{msg}</p>}
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage} empty="No campaigns yet"
        columns={[
          { header: 'Name', cell: (r: any) => <Link className="text-indigo-600 font-medium" href={`/campaigns/${r.id}`}>{r.name}</Link> },
          { header: 'Subject', cell: (r: any) => r.subject },
          { header: 'Status', cell: (r: any) => r.status },
          { header: 'Template', cell: (r: any) => (r.template && r.template.name) ?? '—' },
          { header: 'Segment', cell: (r: any) => (r.segment && r.segment.name) ?? '—' },
          { header: 'Sent', cell: (r: any) => r.sentCount }, { header: 'Opened', cell: (r: any) => r.openCount }, { header: 'Clicked', cell: (r: any) => r.clickCount },
          { header: '', cell: (r: any) => canWrite ? (<button className="text-red-600" onClick={() => onDelete(r.id)}>Delete</button>) : null },
        ]} />
      {creating && <FormModal title="New campaign" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/campaigns', v); reload(); }}
        fields={[
          { name: 'name', label: 'Campaign name', required: true },
          { name: 'subject', label: 'Email subject', required: true },
          { name: 'fromName', label: 'From name', required: true },
          { name: 'fromEmail', label: 'From email', type: 'email', required: true },
          { name: 'status', label: 'Status', type: 'select', options: STATUSES.map((s) => ({ value: s, label: s })) },
        ]} />}
    </div>
  );
}
