'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { DataTable, errMsg, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Reviews() {
  const canWrite = useMe().permissions.includes('commerce.write'); const [err, setErr] = useState('');
  const { data, error, reload } = useList(() => api('/commerce/reviews'), []);
  const decide = async (id: string, status: string) => { setErr(''); try { await post(`/commerce/reviews/${id}/decision`, { status }); reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Product reviews</h1>
      <p className="text-sm text-slate-500">A review appears in the shop only after you approve it.</p>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <DataTable rows={data ?? null} error={error} empty="No reviews yet" columns={[
        { header: 'Product', cell: (r: any) => r.title ?? '—' }, { header: 'Rating', cell: (r: any) => `${r.rating} of 5` }, { header: 'Comment', cell: (r: any) => r.comment || '—' }, { header: 'By', cell: (r: any) => r.author }, { header: 'Status', cell: (r: any) => r.status },
        { header: '', cell: (r: any) => canWrite && <span className="space-x-3">{r.status !== 'APPROVED' && <button className="text-indigo-600" onClick={() => decide(r.id, 'APPROVED')}>Approve</button>}{r.status !== 'REJECTED' && <button className="text-red-600" onClick={() => decide(r.id, 'REJECTED')}>Reject</button>}</span> },
      ]} />
    </div>
  );
}
