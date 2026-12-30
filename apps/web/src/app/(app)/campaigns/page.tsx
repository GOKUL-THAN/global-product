'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { fromLocalInput } from '@/lib/format';

const STATUSES = ['DRAFT', 'SCHEDULED', 'SENDING', 'COMPLETED', 'PAUSED', 'CANCELLED'];
export default function Campaigns() {
  const me = useMe(); const canWrite = me.permissions.includes('campaigns.write');
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false); const [bouncing, setBouncing] = useState(false); const [msg, setMsg] = useState('');
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); reload(); } catch (e) { setMsg(errMsg(e)); } };
  const onDelete = (id: string) => act(() => api(`/campaigns/${id}`, { method: 'DELETE' }), 'Campaign deleted');
  const all = useList(() => api('/campaigns?pageSize=100'), [creating]); const templates = useList(() => api('/campaigns/templates?pageSize=100'), []); const segments = useList(() => api('/campaigns/segments?pageSize=100'), []);
  const { data, error, reload } = useList(() => api(`/campaigns?page=${page}&pageSize=15&q=${encodeURIComponent(q)}&status=${status}`), [q, status, page]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Campaigns</h1>
        <div className="flex flex-wrap gap-2">{canWrite && <button className={btn} onClick={() => setBouncing(true)}>Record bounces</button>}{canWrite && <button className={btn} onClick={() => setCreating(true)}>New campaign</button>}</div></div>
      <div className="flex flex-wrap gap-2"><input aria-label="Search campaigns" placeholder="Search name, subject" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
        <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={inputCls + ' max-w-[10rem]'}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
      {msg && <p role="status" className="text-sm text-fg">{msg}</p>}
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage} empty="No campaigns yet"
        columns={[
          { header: 'Name', cell: (r: any) => <Link className="text-accent-text font-medium" href={`/campaigns/${r.id}`}>{r.name}</Link> },
          { header: 'Subject', cell: (r: any) => r.subject },
          { header: 'Status', cell: (r: any) => r.status },
          { header: 'Template', cell: (r: any) => (r.template && r.template.name) ?? '—' },
          { header: 'Segment', cell: (r: any) => (r.segment && r.segment.name) ?? '—' },
          { header: 'Sent', cell: (r: any) => r.sentCount }, { header: 'Opened', cell: (r: any) => r.openCount }, { header: 'Clicked', cell: (r: any) => r.clickCount },
          { header: '', cell: (r: any) => canWrite ? (<button className="text-danger" onClick={() => onDelete(r.id)}>Delete</button>) : null },
        ]} />
      {bouncing && <FormModal title="Record bounced addresses" onClose={() => setBouncing(false)} fields={[{ name: 'emails', label: 'Addresses, one per line or comma separated', type: 'textarea', required: true }]} onSubmit={async (v) => { const r = await post('/campaigns/bounces', { emails: v.emails.split(/[\s,;]+/).filter(Boolean) }); setMsg(`${r.marked} contact(s) will no longer be mailed`); reload(); }} />}
      {creating && <FormModal title="New campaign" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/campaigns', { ...v, followUpDays: v.followUpDays ? Number(v.followUpDays) : undefined, scheduledAt: v.scheduledAt ? fromLocalInput(v.scheduledAt) : undefined, ...(v.scheduledAt ? { status: 'SCHEDULED' } : {}) }); reload(); }}
        fields={[
          { name: 'name', label: 'Campaign name', required: true },
          { name: 'subject', label: 'Email subject', required: true },
          { name: 'fromName', label: 'From name', required: true },
          { name: 'fromEmail', label: 'From email', type: 'email', required: true },
          { name: 'subjectB', label: 'Second subject line (A/B test)' },
          { name: 'templateId', label: 'Template', type: 'select', options: (templates.data?.items ?? []).map((t: any) => ({ value: t.id, label: t.name })) },
          { name: 'segmentId', label: 'Segment', type: 'select', options: (segments.data?.items ?? []).map((t: any) => ({ value: t.id, label: t.name })) },
          { name: 'scheduledAt', label: 'Send on (date, optional)', type: 'date' },
          { name: 'followUpOfId', label: 'Follow-up to campaign', type: 'select', options: (all.data?.items ?? []).map((c: any) => ({ value: c.id, label: c.name })) },
          { name: 'followUpDays', label: 'Days after it was sent', type: 'number' },
          { name: 'followUpAudience', label: 'Follow-up audience', type: 'select', options: [{ value: 'ALL', label: 'Everyone it reached' }, { value: 'UNOPENED', label: 'Did not open' }, { value: 'UNCLICKED', label: 'Did not click' }] },
        ]} />}
    </div>
  );
}
