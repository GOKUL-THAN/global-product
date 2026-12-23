'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Store() {
  const me = useMe(); const admin = me.permissions.includes('commerce.admin'); const canWrite = me.permissions.includes('commerce.write');
  const settings = useList(() => api('/commerce/settings'), []); const listings = useList(() => api('/commerce/listings'), []);
  const [modal, setModal] = useState<'store' | 'listing' | null>(null); const [err, setErr] = useState('');
  const { store, warehouses = [], products = [] } = settings.data ?? {};
  const change = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); listings.reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Online store</h1>
        <div className="flex items-center gap-2"><Link className="text-sm text-indigo-600" href="/commerce/orders">Orders</Link>
          {admin && <button className={btn2} onClick={() => setModal('store')}>{store ? 'Store settings' : 'Set up store'}</button>}
          {canWrite && store && <button className={btn} onClick={() => setModal('listing')}>List a product</button>}</div></div>
      {settings.error && <p role="alert" className="text-sm text-red-600">{settings.error}</p>}{err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      {settings.data && (store ? <p className="rounded bg-white p-3 text-sm ring-1 ring-slate-200">{store.name} is <strong>{store.isOpen ? 'open' : 'closed'}</strong>. {store.isOpen && <>Public address: <a className="text-indigo-600" target="_blank" rel="noreferrer" href={`/shop/${store.slug}`}>/shop/{store.slug}</a></>}</p>
        : <p className="text-sm text-slate-600">No store yet. You need an Inventory warehouse and products first.</p>)}
      <DataTable rows={listings.data} error={listings.error} loading empty="Nothing listed yet" columns={[
        { header: 'Title', cell: (l: any) => l.title }, { header: 'Price before GST', cell: (l: any) => inr(l.pricePaise) },
        { header: 'Visible', cell: (l: any) => <input type="checkbox" aria-label={`${l.title} visible`} disabled={!canWrite} checked={l.isPublished} onChange={(e) => change(() => api(`/commerce/listings/${l.id}`, { method: 'PATCH', body: JSON.stringify({ isPublished: e.target.checked }) }))} /> },
        { header: '', cell: (l: any) => canWrite && <button className="text-red-600" onClick={() => change(() => api(`/commerce/listings/${l.id}`, { method: 'DELETE' }))}>Remove</button> }]} />
      {modal === 'store' && <FormModal title="Store settings" onClose={() => setModal(null)} initial={store ? { slug: store.slug, name: store.name, warehouseId: store.warehouseId, isOpen: String(store.isOpen) } : { isOpen: 'false' }}
        onSubmit={async (v) => { await api('/commerce/store', { method: 'PUT', body: JSON.stringify({ slug: v.slug, name: v.name, warehouseId: v.warehouseId, isOpen: v.isOpen === 'true' }) }); settings.reload(); }}
        fields={[{ name: 'name', label: 'Store name', required: true }, { name: 'slug', label: 'Web address (lower-case, digits, -)', required: true },
          { name: 'warehouseId', label: 'Ships from', type: 'select', required: true, options: warehouses.map((w: any) => ({ value: w.id, label: w.name })) },
          { name: 'isOpen', label: 'Status', type: 'select', required: true, options: [{ value: 'false', label: 'Closed' }, { value: 'true', label: 'Open to the public' }] }]} />}
      {modal === 'listing' && <FormModal title="List a product" submitLabel="List" onClose={() => setModal(null)}
        onSubmit={async (v) => { await post('/commerce/listings', { productId: v.productId, title: v.title, description: v.description, pricePaise: v.price ? Math.round(Number(v.price) * 100) : undefined }); listings.reload(); }}
        fields={[{ name: 'productId', label: 'Inventory product', type: 'select', required: true, options: products.map((p: any) => ({ value: p.id, label: `${p.sku} ${p.name}` })) }, { name: 'price', label: 'Price before GST (₹, blank = product price)', type: 'number' }, { name: 'title', label: 'Shop title (blank = product name)' }, { name: 'description', label: 'Description', type: 'textarea' }]} />}
    </div>
  );
}
