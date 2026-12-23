'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { btn, btn2, DataTable, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

const STATUSES = ['', 'DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'SUPERSEDED'];
function List() {
  const me = useMe(); const dealId = useSearchParams().get('dealId') ?? ''; const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const { data, error } = useList<any>(() => api(`/crm/quotes?page=${page}&pageSize=20${status ? `&status=${status}` : ''}${dealId ? `&dealId=${dealId}` : ''}`), [status, page, dealId]);
  return (
    <div className="space-y-4"><div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Quotes</h1>{me.permissions.includes('crm.write') && <Link className={btn} href={`/crm/quotes/new${dealId ? `?dealId=${dealId}` : ''}`}>New quote</Link>}</div>
      <div className="flex gap-2 text-sm">{STATUSES.map((s) => <button key={s || 'all'} className={status === s ? btn : btn2} onClick={() => { setStatus(s); setPage(1); }}>{s ? s[0] + s.slice(1).toLowerCase() : 'All'}</button>)}</div>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={20} onPage={setPage} empty="No quotes yet."
        columns={[{ header: 'Number', cell: (q: any) => <Link className="text-indigo-600" href={`/crm/quotes/${q.id}`}>{q.number}</Link> }, { header: 'Title', cell: (q: any) => q.title }, { header: 'Deal', cell: (q: any) => q.dealName },
          { header: 'Total', cell: (q: any) => inr(q.totalPaise) }, { header: 'Valid until', cell: (q: any) => q.validUntil }, { header: 'Status', cell: (q: any) => (q.expired ? 'SENT (expired)' : q.status) }]} />
    </div>
  );
}
export default function Page() { return <Suspense fallback={<p className="text-slate-500">Loading…</p>}><List /></Suspense>; }
