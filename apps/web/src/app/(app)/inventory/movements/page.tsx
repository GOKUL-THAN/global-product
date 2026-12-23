'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { DataTable, inputCls, inr, useList } from '@/components/ui';

const TYPES = ['RECEIPT', 'ISSUE', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'RETURN_IN', 'RETURN_OUT'];
export default function Movements() {
  const [type, setType] = useState(''); const [page, setPage] = useState(1);
  const { data, error } = useList(() => api(`/inventory/movements?page=${page}&pageSize=25${type ? `&type=${type}` : ''}`), [type, page]);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Stock ledger</h1>
      <select aria-label="Movement type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className={inputCls + ' max-w-[14rem]'}><option value="">All movements</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={25} onPage={setPage}
        columns={[{ header: 'When', cell: (m: any) => new Date(m.createdAt).toLocaleString() }, { header: 'Type', cell: (m: any) => m.type }, { header: 'SKU', cell: (m: any) => m.sku }, { header: 'Warehouse', cell: (m: any) => m.warehouse },
          { header: 'Qty', cell: (m: any) => (m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta) }, { header: 'Cost', cell: (m: any) => inr(m.totalCostPaise) }, { header: 'Note', cell: (m: any) => m.note ?? m.refType ?? '' }]} /></div>
  );
}
