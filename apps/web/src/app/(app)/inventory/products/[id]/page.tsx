'use client';
import { CustomFields } from '@/components/custom-fields';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post, upload } from '@/lib/api';
import { btn, btn2, errMsg, FormModal, inputCls, inr, UploadModal, useList } from '@/components/ui';
import { Barcode } from '@/components/barcode';
import { downloadFile } from '@/lib/download';
import { useMe } from '@/lib/me';

const put = (path: string, body: unknown) => api(path, { method: 'PUT', body: JSON.stringify(body) });

export default function ProductPage() {
  const { id } = useParams<{ id: string }>(); const me = useMe(); const canWrite = me.permissions.includes('inventory.write'); const isAdmin = me.permissions.includes('inventory.admin');
  const p = useList<any>(() => api(`/inventory/products/${id}`), [id]); const d = useList<any>(() => api(`/inventory/products/${id}/details`), [id]);
  const all = useList<any>(() => api('/inventory/products?pageSize=100'), []); const whs = useList<any>(() => api('/inventory/warehouses'), []); const bins = useList<any>(() => api('/inventory/bins'), []);
  const [modal, setModal] = useState<'variants' | 'component' | 'assemble' | 'unit' | 'bin' | 'image' | null>(null); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  if (p.error || d.error) return <p role="alert" className="text-red-600">{p.error || d.error}</p>;
  if (!p.data || !d.data) return <p className="text-slate-500">Loading…</p>;
  const product = p.data, info = d.data;
  const warehouses = (whs.data?.items ?? whs.data ?? []).map((w: any) => ({ value: w.id, label: w.name }));
  const run = async (fn: () => Promise<unknown>, done = 'Saved') => { setErr(''); setMsg(''); try { await fn(); setMsg(done); d.reload(); p.reload(); } catch (e) { setErr(errMsg(e)); } };
  const components = info.components.map((c: any) => ({ productId: c.productId, qty: c.qty }));
  const box = 'rounded-lg bg-white p-4 ring-1 ring-slate-200';
  return (
    <div className="space-y-4">
      <Link href="/inventory/products" className="text-sm text-indigo-600">← Products</Link>
      <h1 className="text-2xl font-semibold">{product.name} <span className="text-base font-normal text-slate-500">{product.sku}</span></h1>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}{msg && <p role="status" className="text-sm text-green-700">{msg}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <section className={box}><h2 className="mb-2 font-medium">Barcode label</h2><Barcode value={product.barcode || product.sku} /><div><button className={btn2} onClick={() => window.print()}>Print</button></div></section>
        <section className={box}><h2 className="mb-2 font-medium">Stock costing</h2>
          <select aria-label="Costing method" className={inputCls + ' max-w-xs'} disabled={!isAdmin} value={info.costingMethod} onChange={(e) => run(() => put(`/inventory/products/${id}/costing`, { method: e.target.value }))}><option value="AVERAGE">Weighted average</option><option value="FIFO">First in, first out</option><option value="LIFO">Last in, first out</option></select>
          <p className="mt-1 text-xs text-slate-500">Can be changed only while there is no stock.</p>
          <h2 className="mb-1 mt-3 font-medium">Image</h2><div className="space-x-2">{info.hasImage && <button className={btn2} onClick={() => run(() => downloadFile(`/inventory/products/${id}/image`, `${product.sku}-image`), 'Downloaded')}>Download image</button>}{canWrite && <button className={btn2} onClick={() => setModal('image')}>Upload image</button>}</div></section>
        <section className={box}><h2 className="mb-2 font-medium">Variants</h2>
          <ul className="text-sm">{info.variants.map((v: any) => <li key={v.id}><Link className="text-indigo-600" href={`/inventory/products/${v.id}`}>{v.sku}</Link> {v.variantLabel}</li>)}{!info.variants.length && <li className="text-slate-500">None.</li>}</ul>
          {canWrite && <button className={btn2 + ' mt-2'} onClick={() => setModal('variants')}>Add variants</button>}</section>
        <section className={box}><h2 className="mb-2 font-medium">Kit components</h2>
          <ul className="text-sm">{info.components.map((c: any) => <li key={c.productId} className="flex justify-between"><span>{c.qty} × {c.name ?? c.productId}</span>{canWrite && <button className="text-red-600" onClick={() => run(() => put(`/inventory/products/${id}/kit`, { components: components.filter((x: any) => x.productId !== c.productId) }))}>Remove</button>}</li>)}{!info.components.length && <li className="text-slate-500">Not a kit.</li>}</ul>
          {canWrite && <div className="mt-2 space-x-2"><button className={btn2} onClick={() => setModal('component')}>Add component</button>{!!info.components.length && <button className={btn} onClick={() => setModal('assemble')}>Assemble</button>}</div>}</section>
        <section className={box}><h2 className="mb-2 font-medium">Other units</h2>
          <ul className="text-sm">{info.uoms.map((u: any) => <li key={u.id}>1 {u.name} = {u.factor} {product.unit}</li>)}{!info.uoms.length && <li className="text-slate-500">Only {product.unit}.</li>}</ul>
          {canWrite && <button className={btn2 + ' mt-2'} onClick={() => setModal('unit')}>Add unit</button>}</section>
        <section className={box}><h2 className="mb-2 font-medium">Shelf location</h2>
          <ul className="text-sm">{info.bins.map((b: any) => <li key={b.warehouseId}>{warehouses.find((w: any) => w.value === b.warehouseId)?.label}: <b>{bins.data?.find((x: any) => x.id === b.binId)?.code}</b></li>)}{!info.bins.length && <li className="text-slate-500">Not set.</li>}</ul>
          {canWrite && <button className={btn2 + ' mt-2'} onClick={() => setModal('bin')}>Set bin</button>}</section>
      </div>
      <p className="text-sm text-slate-600">Cost {inr(product.costPaise)} · Price {inr(product.sellPaise)}</p>
      {modal === 'variants' && <FormModal title="Add variants" onClose={() => setModal(null)} fields={[{ name: 'labels', label: 'Labels, separated by commas (e.g. Red, Blue)', required: true }]} onSubmit={async (v) => { await post(`/inventory/products/${id}/variants`, { labels: v.labels.split(',').map((x) => x.trim()).filter(Boolean) }); d.reload(); }} />}
      {modal === 'component' && <FormModal title="Add component" onClose={() => setModal(null)} fields={[{ name: 'productId', label: 'Product', type: 'select', required: true, options: (all.data?.items ?? []).filter((x: any) => x.id !== id).map((x: any) => ({ value: x.id, label: `${x.sku} ${x.name}` })) }, { name: 'qty', label: 'Quantity per kit', type: 'number', required: true }]}
        onSubmit={async (v) => { await put(`/inventory/products/${id}/kit`, { components: [...components.filter((x: any) => x.productId !== v.productId), { productId: v.productId, qty: Number(v.qty) }] }); d.reload(); }} />}
      {modal === 'assemble' && <FormModal title="Assemble kits" submitLabel="Assemble" onClose={() => setModal(null)} fields={[{ name: 'warehouseId', label: 'Warehouse', type: 'select', required: true, options: warehouses }, { name: 'qty', label: 'How many', type: 'number', required: true }]} onSubmit={async (v) => { await post(`/inventory/products/${id}/assemble`, { warehouseId: v.warehouseId, qty: Number(v.qty) }); p.reload(); setMsg('Assembled'); }} />}
      {modal === 'unit' && <FormModal title="Add unit" onClose={() => setModal(null)} fields={[{ name: 'name', label: 'Unit name (e.g. box)', required: true }, { name: 'factor', label: `How many ${product.unit} it holds`, type: 'number', required: true }]} onSubmit={async (v) => { await post(`/inventory/products/${id}/units`, { name: v.name, factor: Number(v.factor) }); d.reload(); }} />}
      {modal === 'bin' && <FormModal title="Set bin" onClose={() => setModal(null)} fields={[{ name: 'bin', label: 'Bin', type: 'select', required: true, options: (bins.data ?? []).map((b: any) => ({ value: `${b.warehouseId}|${b.id}`, label: `${warehouses.find((w: any) => w.value === b.warehouseId)?.label} – ${b.code}` })) }]} onSubmit={async (v) => { const [warehouseId, binId] = v.bin.split('|'); await put(`/inventory/products/${id}/bin`, { warehouseId, binId }); d.reload(); }} />}
      {modal === 'image' && <UploadModal title="Upload image (PNG or JPEG)" onClose={() => setModal(null)} onSubmit={async (fd) => { await upload(`/inventory/products/${id}/image`, fd); d.reload(); }} />}
      <CustomFields entity="product" recordId={id} />
    </div>
  );
}
