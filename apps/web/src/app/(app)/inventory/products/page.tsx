'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inputCls, inr, useList, ErrorNote } from '@/components/ui';
import { useMe } from '@/lib/me';
import { useCustomColumns } from '@/components/custom-fields';
import { ProductCsv } from '@/components/product-import';

const rupees = (v?: string) => (v ? Math.round(Number(v) * 100) : undefined);
const num = (v?: string) => (v ? Number(v) : undefined);

export default function Products() {
  const canWrite = useMe().permissions.includes('inventory.write');
  const [q, setQ] = useState(''); const [cat, setCat] = useState(''); const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false); const [newCat, setNewCat] = useState(false); const [edit, setEdit] = useState<any>(null); const [msg, setMsg] = useState('');
  const cats = useList(() => api('/inventory/categories'), []);
  const { data, error, reload } = useList(() => api(`/inventory/products?page=${page}&pageSize=15&q=${encodeURIComponent(q)}${cat ? `&categoryId=${cat}` : ''}`), [q, cat, page]);
  const custom = useCustomColumns('product', data?.items);
  const catOpts = (cats.data ?? []).map((c: any) => ({ value: c.id, label: c.name }));
  const fields = (creating: boolean) => [
    ...(creating ? [{ name: 'sku', label: 'SKU', required: true }] : []),
    { name: 'name', label: 'Name', required: true }, { name: 'categoryId', label: 'Category', type: 'select' as const, options: catOpts },
    { name: 'unit', label: 'Unit (pcs, kg…)' }, { name: 'barcode', label: 'Barcode' },
    { name: 'tracking', label: 'Tracking', type: 'select' as const, required: true, options: [{ value: 'NONE', label: 'None' }, { value: 'BATCH', label: 'Batch / expiry' }, { value: 'SERIAL', label: 'Serial numbers' }] },
    { name: 'cost', label: 'Cost price (₹)', type: 'number' as const }, { name: 'sell', label: 'Selling price (₹)', type: 'number' as const },
    { name: 'hsn', label: 'HSN code' }, { name: 'gstRate', label: 'GST rate %', type: 'select' as const, options: [0, 5, 12, 18, 28].map((r) => ({ value: String(r), label: `${r}%` })) },
    { name: 'reorderLevel', label: 'Reorder level', type: 'number' as const }, { name: 'reorderQty', label: 'Reorder quantity', type: 'number' as const },
  ];
  const body = (v: Record<string, string>) => ({ sku: v.sku, name: v.name, categoryId: v.categoryId, unit: v.unit, barcode: v.barcode, tracking: v.tracking, costPaise: rupees(v.cost), sellPaise: rupees(v.sell), hsn: v.hsn, gstRate: num(v.gstRate), reorderLevel: num(v.reorderLevel), reorderQty: num(v.reorderQty) });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Products</h1>{canWrite && <div className="flex flex-wrap gap-2"><button className={btn2} onClick={() => setNewCat(true)}>New category</button><button className={btn} onClick={() => setCreating(true)}>New product</button></div>}</div>
      <div className="flex flex-wrap gap-2"><input aria-label="Search" placeholder="Search SKU, name, barcode" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
        <select aria-label="Category filter" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1); }} className={inputCls + ' max-w-[12rem]'}><option value="">All categories</option>{catOpts.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
      <ProductCsv canWrite={canWrite} onDone={reload} />
      <ErrorNote>{msg}</ErrorNote>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage}
        columns={[{ header: 'SKU', cell: (p: any) => <Link className="text-accent-text" href={`/inventory/products/${p.id}`}>{p.sku}</Link> }, { header: 'Name', cell: (p: any) => p.name }, { header: 'Category', cell: (p: any) => p.category?.name ?? '—' }, { header: 'Tracking', cell: (p: any) => p.tracking },
          { header: 'On hand', cell: (p: any) => `${p.onHand} ${p.unit}` }, { header: 'Cost', cell: (p: any) => inr(p.costPaise) }, { header: 'Price', cell: (p: any) => inr(p.sellPaise) },
          ...custom, { header: '', cell: (p: any) => canWrite && <span className="space-x-3"><button className="text-accent-text" onClick={() => setEdit(p)}>Edit</button>
            <button className="text-danger" onClick={async () => { if (!confirm(`Delete ${p.sku}?`)) return; setMsg(''); try { await api(`/inventory/products/${p.id}`, { method: 'DELETE' }); reload(); } catch (e) { setMsg(errMsg(e)); } }}>Delete</button></span> }]} />
      {creating && <FormModal title="New product" fields={fields(true)} initial={{ tracking: 'NONE', gstRate: '18' }} onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/inventory/products', body(v)); reload(); }} />}
      {edit && <FormModal title={`Edit ${edit.sku}`} fields={fields(false)} onClose={() => setEdit(null)}
        initial={{ name: edit.name, categoryId: edit.categoryId ?? '', unit: edit.unit, barcode: edit.barcode ?? '', tracking: edit.tracking, cost: String(edit.costPaise / 100), sell: String(edit.sellPaise / 100), hsn: edit.hsn ?? '', gstRate: String(edit.gstRate), reorderLevel: String(edit.reorderLevel), reorderQty: String(edit.reorderQty) }}
        onSubmit={async (v) => { const { sku, ...b } = body(v); b.categoryId ??= null as any; b.barcode ??= null as any; b.hsn ??= null as any; await api(`/inventory/products/${edit.id}`, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(Object.entries(b).filter(([, x]) => x !== undefined))) }); reload(); }} />}
      {newCat && <FormModal title="New category" fields={[{ name: 'name', label: 'Name', required: true }]} onClose={() => setNewCat(false)} onSubmit={async (v) => { await post('/inventory/categories', v); cats.reload(); }} />}
    </div>
  );
}
