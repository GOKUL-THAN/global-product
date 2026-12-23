'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { useMe } from '@/lib/me';
import { DataTable, errMsg, useList } from '@/components/ui';

export default function MailLog() {
  const canRetry = useMe().permissions.includes('admin.organization.manage');
  const [page, setPage] = useState(1); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api(`/admin/mail-log?page=${page}&pageSize=20`), [page]);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Email delivery log</h1>
      {data && !data.configured && <p className="text-sm text-amber-700">No mail server is configured, so nothing is being delivered or logged here.</p>}
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={20} onPage={setPage}
        columns={[{ header: 'When', cell: (r: any) => new Date(r.createdAt).toLocaleString() }, { header: 'To', cell: (r: any) => r.to }, { header: 'Subject', cell: (r: any) => r.subject }, { header: 'Status', cell: (r: any) => r.status }, { header: 'Attempts', cell: (r: any) => r.attempts }, { header: 'Last error', cell: (r: any) => r.lastError ?? '—' },
          { header: '', cell: (r: any) => canRetry && r.status === 'FAILED' && <button className="text-indigo-600" onClick={async () => { setMsg(''); try { await post(`/admin/mail-log/${r.id}/retry`); reload(); } catch (e) { setMsg(errMsg(e)); } }}>Retry</button> }]} />
    </div>
  );
}
