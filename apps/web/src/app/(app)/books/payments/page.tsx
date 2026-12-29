'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { DataTable, inr, useList } from '@/components/ui';
import { formatDay } from '@/lib/format';

export default function Payments() {
  const [page, setPage] = useState(1);
  const { data, error } = useList(() => api(`/books/payments?page=${page}&pageSize=20`), [page]);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Payments</h1>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={20} onPage={setPage}
        columns={[{ header: 'Date', cell: (p: any) => formatDay(p.date) }, { header: 'Type', cell: (p: any) => (p.kind === 'RECEIVED' ? 'Received' : 'Made') },
          { header: 'Document', cell: (p: any) => p.invoice?.number ?? p.bill?.number }, { header: 'Party', cell: (p: any) => p.invoice?.customer.name ?? p.bill?.vendor.name }, { header: 'Method', cell: (p: any) => p.method }, { header: 'Amount', cell: (p: any) => inr(p.amountPaise) }]} /></div>
  );
}
