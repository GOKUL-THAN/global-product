'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inputCls, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

const put = (path: string, body: unknown) => api(path, { method: 'PUT', body: JSON.stringify(body) });

export default function InventoryTools() {
  const me = useMe(); const canWrite = me.permissions.includes('inventory.write'); const isAdmin = me.permissions.includes('inventory.admin');
  const [code, setCode] = useState(''); const [found, setFound] = useState<any>(null); const [err, setErr] = useState(''); const [modal, setModal] = useState<'bin' | 'price' | 'assign' | null>(null); const [listName, setListName] = useState('');
  const avail = useList<any>(() => api('/inventory/availability'), []); const lists = useList<any>(() => api('/inventory/price-lists'), []); const bins = useList<any>(() => api('/inventory/bins'), []);
  const whs = useList<any>(() => api('/inventory/warehouses'), []); const products = useList<any>(() => api('/inventory/products?pageSize=100'), []); const customers = useList<any>(() => api('/inventory/partners?kind=CUSTOMER&pageSize=100'), []);
  const warehouses = (whs.data?.items ?? whs.data ?? []).map((w: any) => ({ value: w.id, label: w.name }));
  const productName = (id: string) => (products.data?.items ?? []).find((x: any) => x.id === id)?.name ?? id;
  async function scan(e: React.FormEvent) { e.preventDefault(); setErr(''); setFound(null); try { setFound(await api(`/inventory/lookup?code=${encodeURIComponent(code)}`)); setCode(''); } catch (x) { setErr(errMsg(x)); } }
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Scan, availability and pricing</h1>
      <section className="space-y-2"><h2 className="font-medium">Scan or type a barcode / SKU</h2>
        <form onSubmit={scan} className="flex gap-2"><input aria-label="Barcode or SKU" autoFocus value={code} onChange={(e) => setCode(e.target.value)} className={inputCls + ' max-w-xs'} /><button className={btn}>Look up</button></form>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        {found && <div className="rounded-lg bg-white p-3 text-sm ring-1 ring-slate-200"><b>{found.name}</b> · {found.sku} · {inr(found.sellPaise)}<ul>{found.stock.map((s: any) => <li key={s.warehouse}>{s.warehouse}: {s.qty}{s.bin ? ` (bin ${s.bin})` : ''}</li>)}{!found.stock.length && <li>No stock.</li>}</ul></div>}</section>
      <section className="space-y-2"><h2 className="font-medium">Availability</h2>
        <DataTable rows={avail.data} error={avail.error} empty="No stock yet" columns={[{ header: 'SKU', cell: (r: any) => r.sku }, { header: 'Product', cell: (r: any) => r.name }, { header: 'Warehouse', cell: (r: any) => r.warehouse }, { header: 'On hand', cell: (r: any) => r.onHand }, { header: 'Reserved', cell: (r: any) => r.reserved }, { header: 'Available', cell: (r: any) => r.available }]} /></section>
      <section className="space-y-2"><div className="flex items-center justify-between"><h2 className="font-medium">Price lists</h2>{isAdmin && <span className="space-x-2"><button className={btn2} onClick={() => setModal('assign')}>Assign to customer</button><button className={btn} onClick={() => setModal('price')}>Set a price</button></span>}</div>
        {!lists.data?.length ? <p className="text-sm text-slate-500">No price lists yet.</p> : lists.data.map((l: any) => <div key={l.id} className="rounded-lg bg-white p-3 text-sm ring-1 ring-slate-200"><b>{l.name}</b><ul>{l.items.map((i: any) => <li key={i.productId}>{productName(i.productId)}: {inr(i.pricePaise)}</li>)}</ul></div>)}</section>
      <section className="space-y-2"><div className="flex items-center justify-between"><h2 className="font-medium">Bins</h2>{canWrite && <button className={btn2} onClick={() => setModal('bin')}>New bin</button>}</div>
        <p className="text-sm">{(bins.data ?? []).map((b: any) => `${warehouses.find((w: any) => w.value === b.warehouseId)?.label ?? ''} ${b.code}`).join(', ') || <span className="text-slate-500">No bins yet.</span>}</p></section>
      {modal === 'bin' && <FormModal title="New bin" onClose={() => setModal(null)} fields={[{ name: 'warehouseId', label: 'Warehouse', type: 'select', required: true, options: warehouses }, { name: 'code', label: 'Bin code', required: true }]} onSubmit={async (v) => { await post('/inventory/bins', v); bins.reload(); }} />}
      {modal === 'price' && <FormModal title="Set a price" onClose={() => setModal(null)} initial={{ name: listName }} fields={[{ name: 'name', label: 'Price list name', required: true }, { name: 'productId', label: 'Product', type: 'select', required: true, options: (products.data?.items ?? []).map((x: any) => ({ value: x.id, label: `${x.sku} ${x.name}` })) }, { name: 'price', label: 'Price (₹)', type: 'number', required: true }]}
        onSubmit={async (v) => { const current = (lists.data ?? []).find((l: any) => l.name === v.name)?.items ?? []; await put('/inventory/price-lists', { name: v.name, items: [...current.filter((i: any) => i.productId !== v.productId), { productId: v.productId, pricePaise: Math.round(Number(v.price) * 100) }] }); setListName(v.name); lists.reload(); }} />}
      {modal === 'assign' && <FormModal title="Assign price list" onClose={() => setModal(null)} fields={[{ name: 'partnerId', label: 'Customer', type: 'select', required: true, options: (customers.data?.items ?? []).map((c: any) => ({ value: c.id, label: c.name })) }, { name: 'priceListId', label: 'Price list (none = standard price)', type: 'select', options: (lists.data ?? []).map((l: any) => ({ value: l.id, label: l.name })) }]}
        onSubmit={async (v) => { await put(`/inventory/partners/${v.partnerId}/price-list`, { priceListId: v.priceListId }); customers.reload(); }} />}
    </div>
  );
}
