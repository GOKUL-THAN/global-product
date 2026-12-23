'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, inputCls, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

type Op = 'receive' | 'issue' | 'transfer' | 'adjust';
const serials = (v?: string) => (v ? v.split(/[\s,]+/).filter(Boolean) : undefined);

export default function Stock() {
  const perms = useMe().permissions; const canWrite = perms.includes('inventory.write'); const canAdmin = perms.includes('inventory.admin');
  const [wh, setWh] = useState(''); const [low, setLow] = useState(false); const [q, setQ] = useState(''); const [op, setOp] = useState<Op | null>(null); const [done, setDone] = useState('');
  const whs = useList(() => api('/inventory/warehouses'), []);
  const prods = useList(() => api('/inventory/products?activeOnly=true&pageSize=100'), []);
  const { data, error, reload } = useList(() => api(`/inventory/reports/stock?${wh ? `warehouseId=${wh}&` : ''}${low ? 'lowStock=true&' : ''}q=${encodeURIComponent(q)}`), [wh, low, q]);
  const wOpts = (whs.data ?? []).filter((w: any) => w.isActive).map((w: any) => ({ value: w.id, label: `${w.code} – ${w.name}` }));
  const pOpts = (prods.data?.items ?? []).map((p: any) => ({ value: p.id, label: `${p.sku} – ${p.name}${p.tracking !== 'NONE' ? ` (${p.tracking.toLowerCase()})` : ''}` }));
  const track = [{ name: 'batchNo', label: 'Batch no (batch-tracked products)' }, { name: 'expiryDate', label: 'Expiry date', type: 'date' as const }, { name: 'serialNos', label: 'Serial numbers (comma or space separated)', type: 'textarea' as const }];
  const P = { name: 'productId', label: 'Product', type: 'select' as const, required: true, options: pOpts };
  const W = (name = 'warehouseId', label = 'Warehouse') => ({ name, label, type: 'select' as const, required: true, options: wOpts });
  const line = (v: Record<string, string>) => ({ productId: v.productId, qty: Number(v.qty), batchNo: v.batchNo, expiryDate: v.expiryDate, serialNos: serials(v.serialNos) });
  const finish = (m: string) => { setDone(m); reload(); };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Stock</h1>
        {canWrite && <div className="flex gap-2"><button className={btn} onClick={() => setOp('receive')}>Receive stock</button><button className={btn2} onClick={() => setOp('issue')}>Issue stock</button><button className={btn2} onClick={() => setOp('transfer')}>Transfer</button>{canAdmin && <button className={btn2} onClick={() => setOp('adjust')}>Adjust</button>}</div>}</div>
      <div className="flex flex-wrap items-center gap-3"><input aria-label="Search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} className={inputCls + ' max-w-xs'} />
        <select aria-label="Warehouse filter" value={wh} onChange={(e) => setWh(e.target.value)} className={inputCls + ' max-w-[14rem]'}><option value="">All warehouses</option>{wOpts.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> Low stock only</label></div>
      {done && <p role="status" className="text-sm text-green-700">{done}</p>}
      <DataTable rows={data?.rows ?? null} error={error} empty="No products yet"
        columns={[{ header: 'SKU', cell: (r: any) => r.sku }, { header: 'Name', cell: (r: any) => r.name }, { header: 'Category', cell: (r: any) => r.category ?? '—' }, { header: 'On hand', cell: (r: any) => `${r.onHand} ${r.unit}` },
          { header: 'Value', cell: (r: any) => inr(r.valuePaise) }, { header: 'Status', cell: (r: any) => (r.low ? <span className="rounded bg-amber-100 px-2 text-amber-800">Low</span> : 'OK') }]} />
      {op === 'receive' && <FormModal title="Receive stock" submitLabel="Receive" onClose={() => setOp(null)} onSubmit={async (v) => { await post('/inventory/receipts', { warehouseId: v.warehouseId, note: v.note, lines: [{ ...line(v), unitCostPaise: v.cost ? Math.round(Number(v.cost) * 100) : undefined }] }); finish('Stock received.'); }}
        fields={[W(), P, { name: 'qty', label: 'Quantity', type: 'number', required: true }, { name: 'cost', label: 'Unit cost (₹, defaults to product cost)', type: 'number' }, ...track, { name: 'note', label: 'Note' }]} />}
      {op === 'issue' && <FormModal title="Issue stock" submitLabel="Issue" onClose={() => setOp(null)} onSubmit={async (v) => { await post('/inventory/issues', { warehouseId: v.warehouseId, note: v.note, lines: [line(v)] }); finish('Stock issued.'); }}
        fields={[W(), P, { name: 'qty', label: 'Quantity', type: 'number', required: true }, { name: 'batchNo', label: 'Batch no (blank = earliest expiry first)' }, track[2], { name: 'note', label: 'Note' }]} />}
      {op === 'transfer' && <FormModal title="Transfer stock" submitLabel="Transfer" onClose={() => setOp(null)} onSubmit={async (v) => { await post('/inventory/transfers', { fromWarehouseId: v.fromWarehouseId, toWarehouseId: v.toWarehouseId, note: v.note, lines: [line(v)] }); finish('Stock transferred.'); }}
        fields={[W('fromWarehouseId', 'From warehouse'), W('toWarehouseId', 'To warehouse'), P, { name: 'qty', label: 'Quantity', type: 'number', required: true }, { name: 'batchNo', label: 'Batch no' }, track[2], { name: 'note', label: 'Note' }]} />}
      {op === 'adjust' && <FormModal title="Adjust stock" submitLabel="Adjust" onClose={() => setOp(null)} onSubmit={async (v) => { await post('/inventory/adjustments', { warehouseId: v.warehouseId, productId: v.productId, delta: Number(v.delta), reason: v.reason, batchNo: v.batchNo, expiryDate: v.expiryDate, serialNos: serials(v.serialNos) }); finish('Stock adjusted.'); }}
        fields={[W(), P, { name: 'delta', label: 'Change (+ adds, − removes)', type: 'number', required: true }, { name: 'reason', label: 'Reason', required: true }, ...track]} />}
    </div>
  );
}
