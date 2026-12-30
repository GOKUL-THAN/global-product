'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { DataTable, errMsg, useList } from '@/components/ui';
import { formatDateTime } from '@/lib/format';

export default function Approvals() {
  const { data, error, reload } = useList<any>(() => api('/automation/approvals'), []);
  const [msg, setMsg] = useState('');
  async function decide(id: string, what: 'approve' | 'reject') {
    setMsg(''); try { await post(`/automation/approvals/${id}/${what}`); setMsg(what === 'approve' ? 'Approved' : 'Rejected'); reload(); } catch (e) { setMsg(errMsg(e)); }
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Flow approvals</h1>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      <DataTable rows={data ?? null} loading={!data} error={error} empty="Nothing is waiting for your approval" columns={[
        { header: 'Request', cell: (r: any) => <><div className="font-medium">{r.title}</div>{r.message && <div className="text-faint">{r.message}</div>}</> },
        { header: 'Flow', cell: (r: any) => r.flowName },
        { header: 'Since', cell: (r: any) => formatDateTime(r.createdAt) },
        { header: '', cell: (r: any) => <span className="space-x-3 whitespace-nowrap"><button className="text-accent-text" onClick={() => decide(r.id, 'approve')}>Approve</button><button className="text-danger" onClick={() => decide(r.id, 'reject')}>Reject</button></span> },
      ]} />
    </div>
  );
}
