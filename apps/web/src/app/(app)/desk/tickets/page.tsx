'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, FormModal, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { ExportButton, useCustomColumns } from '@/components/custom-fields';

const VIEWS = [['open', 'Open'], ['mine', 'Mine'], ['unassigned', 'Unassigned'], ['breached', 'Past SLA'], ['', 'All']] as const;
const slaBadge = (t: any) => { const s = t.sla.resolution.state === 'BREACHED' || t.sla.firstResponse.state === 'BREACHED'; return s ? <span className="rounded bg-red-100 px-1.5 text-xs text-red-700">SLA breached</span> : null; };

function Tickets() {
  const canWrite = useMe().permissions.includes('desk.write'); const sp = useSearchParams();
  const [view, setView] = useState(sp.get('view') ?? 'open'); const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [creating, setCreating] = useState(false);
  const { data, error, reload } = useList(() => api(`/desk/tickets?page=${page}&pageSize=20&view=${view}&q=${encodeURIComponent(q)}`), [view, q, page]);
  const custom = useCustomColumns('ticket', data?.items);
  const agents = useList(() => (canWrite ? api('/desk/agents') : Promise.resolve([])), []);
  return (
    <div className="space-y-4"><div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Tickets</h1><span className="space-x-2"><ExportButton entity="ticket" />{canWrite && <button className={btn} onClick={() => setCreating(true)}>New ticket</button>}</span></div>
      <div role="tablist" className="flex gap-1 border-b">{VIEWS.map(([v, l]) => <button key={l} role="tab" aria-selected={view === v} onClick={() => { setView(v); setPage(1); }} className={`px-3 py-2 text-sm ${view === v ? 'border-b-2 border-indigo-600 font-medium text-indigo-700' : 'text-slate-600'}`}>{l}</button>)}</div>
      <input aria-label="Search" placeholder="Search subject, code, requester" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-sm'} />
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={20} onPage={setPage} empty="No tickets here"
        columns={[{ header: 'Ticket', cell: (t: any) => t.code }, { header: 'Subject', cell: (t: any) => <span><Link className="text-indigo-600" href={`/desk/tickets/${t.id}`}>{t.subject}</Link> {slaBadge(t)}</span> }, { header: 'Requester', cell: (t: any) => t.requesterName }, { header: 'Priority', cell: (t: any) => t.priority }, { header: 'Status', cell: (t: any) => t.status.replace('_', ' ') }, { header: 'Assignee', cell: (t: any) => t.assignee ?? 'Unassigned' }, { header: 'Created', cell: (t: any) => t.createdAt.slice(0, 16).replace('T', ' ') }, ...custom]} />
      {creating && <FormModal title="New ticket" onClose={() => setCreating(false)} initial={{ priority: 'MEDIUM', channel: 'WEB' }} onSubmit={async (v) => { const t = await post('/desk/tickets', v); reload(); location.assign(`/desk/tickets/${t.id}`); }}
        fields={[{ name: 'subject', label: 'Subject', required: true }, { name: 'requesterName', label: 'Requester name', required: true }, { name: 'requesterEmail', label: 'Requester email', type: 'email', required: true }, { name: 'priority', label: 'Priority', type: 'select', options: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((x) => ({ value: x, label: x })) }, { name: 'channel', label: 'Channel', type: 'select', options: ['WEB', 'EMAIL', 'PHONE', 'CHAT'].map((x) => ({ value: x, label: x })) }, { name: 'category', label: 'Category' },
          { name: 'assigneeId', label: 'Assign to', type: 'select', options: (agents.data ?? []).map((a: any) => ({ value: a.id, label: a.fullName })) }, { name: 'description', label: 'Description', type: 'textarea' }]} />}
    </div>
  );
}
export default function Page() { return <Suspense fallback={<p className="text-slate-500">Loading…</p>}><Tickets /></Suspense>; }
