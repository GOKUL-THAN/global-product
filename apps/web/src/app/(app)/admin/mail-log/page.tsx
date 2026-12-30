'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { useMe } from '@/lib/me';
import { DataTable, errMsg, useList, Badge, ErrorNote } from '@/components/ui';
import { formatDateTime } from '@/lib/format';

export default function MailLog() {
  const canRetry = useMe().permissions.includes('admin.organization.manage');
  const [page, setPage] = useState(1); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api(`/admin/mail-log?page=${page}&pageSize=20`), [page]);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Email delivery log</h1>
      {data && !data.configured && <p className="text-sm text-warn">No mail server is configured, so nothing is being delivered or logged here.</p>}
      <ErrorNote>{msg}</ErrorNote>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={20} onPage={setPage}
        columns={[{ header: 'When', cell: (r: any) => formatDateTime(r.createdAt) }, { header: 'To', cell: (r: any) => r.to }, { header: 'Subject', cell: (r: any) => r.subject }, { header: 'Status', cell: (r: any) => <Badge tone={r.status === 'FAILED' ? 'danger' : r.status === 'SENT' ? 'success' : 'neutral'}>{r.status}</Badge> }, { header: 'Attempts', cell: (r: any) => r.attempts }, { header: 'Last error', cell: (r: any) => r.lastError ?? '—' },
          { header: '', cell: (r: any) => canRetry && r.status === 'FAILED' && <button className="text-accent-text" onClick={async () => { setMsg(''); try { await post(`/admin/mail-log/${r.id}/retry`); reload(); } catch (e) { setMsg(errMsg(e)); } }}>Retry</button> }]} />
    </div>
  );
}
