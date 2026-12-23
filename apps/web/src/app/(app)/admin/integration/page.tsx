'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { DataTable, errMsg, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function IntegrationEvents() {
  const canRetry = useMe().permissions.includes('admin.organization.manage');
  const [status, setStatus] = useState('failed'); const [page, setPage] = useState(1); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api(`/admin/integration-events?status=${status}&page=${page}`), [status, page]);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Integration events</h1>
      <p className="max-w-2xl text-sm text-slate-600">Changes in one product (a won CRM deal, a stock shipment…) are delivered to other products asynchronously. If delivery fails — for example Books needs your GSTIN — the event is retried automatically, then parked here for you to fix and retry.</p>
      <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={inputCls + ' max-w-[12rem]'}><option value="failed">Failing</option><option value="pending">Pending</option><option value="published">Delivered</option></select>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={20} onPage={setPage} empty={status === 'failed' ? 'No failed events' : 'No events'}
        columns={[{ header: 'When', cell: (e: any) => new Date(e.createdAt).toLocaleString() }, { header: 'Event', cell: (e: any) => e.type }, { header: 'Attempts', cell: (e: any) => `${e.attempts}${e.failedAt ? ' (gave up)' : e.attempts && !e.publishedAt ? ' (retrying)' : ''}` }, { header: 'Last error', cell: (e: any) => e.lastError ?? '—' },
          { header: '', cell: (e: any) => canRetry && !e.publishedAt && <button className="text-indigo-600" onClick={async () => { setMsg(''); try { await post(`/admin/integration-events/${e.id}/retry`); reload(); } catch (x) { setMsg(errMsg(x)); } }}>Retry</button> }]} /></div>
  );
}
