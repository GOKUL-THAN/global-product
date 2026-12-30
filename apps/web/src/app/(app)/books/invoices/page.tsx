'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { btn, DataTable, inr, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { ExportButton, useCustomColumns } from '@/components/custom-fields';
import { formatDay } from '@/lib/format';

const INV = true;
export default function List() {
  const canWrite = useMe().permissions.includes('books.write');
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const { data, error } = useList(() => api(`/books/invoices?page=${page}&pageSize=15&q=${encodeURIComponent(q)}&status=${status}`), [q, status, page]);
  const custom = useCustomColumns(INV ? 'invoice' : null, data?.items);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{INV ? 'Invoices' : 'Bills'}</h1><span className="flex flex-wrap gap-2">{INV && <ExportButton entity="invoice" />}{canWrite && <Link href="/books/invoices/new" className={btn}>{INV ? 'New invoice' : 'New bill'}</Link>}</span></div>
      <div className="flex flex-wrap gap-2"><input aria-label="Search" placeholder="Search number or name" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
        <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={inputCls + ' max-w-[10rem]'}><option value="">All statuses</option>{(INV ? ['DRAFT', 'SENT', 'PARTIAL', 'PAID', 'CREDITED', 'VOID'] : ['DRAFT', 'OPEN', 'PARTIAL', 'PAID', 'VOID']).map((s) => <option key={s}>{s}</option>)}</select></div>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage}
        columns={[{ header: 'Number', cell: (r: any) => <Link className="text-accent-text" href={`/books/invoices/${r.id}`}>{r.number ?? '(draft)'}</Link> }, { header: INV ? 'Customer' : 'Vendor', cell: (r: any) => (INV ? r.customer : r.vendor).name },
          { header: 'Issued', cell: (r: any) => formatDay(r.issueDate) }, { header: 'Due', cell: (r: any) => formatDay(r.dueDate) }, { header: 'Total', cell: (r: any) => inr(r.totalPaise) }, { header: 'Balance', cell: (r: any) => inr(r.totalPaise - r.paidPaise - r.creditedPaise) }, { header: 'Status', cell: (r: any) => r.status }, ...custom]} />
    </div>
  );
}
