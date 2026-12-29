'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

type Modal = { kind: 'transfer' | 'reserve' | 'drop' | 'landed' } | null;

export default function Fulfilment() {
  const me = useMe(); const canWrite = me.permissions.includes('inventory.write'), isAdmin = me.permissions.includes('inventory.admin');
  const [modal, setModal] = useState<Modal>(null); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const transit = useList<any>(() => api('/inventory/transit'), []);
  const back = useList<any>(() => api('/inventory/reports/backorders'), []);
  const whs = useList<any>(() => api('/inventory/warehouses'), []);
  const products = useList<any>(() => api('/inventory/products?pageSize=100'), []);
  const suppliers = useList<any>(() => api('/inventory/partners?kind=SUPPLIER&pageSize=100'), []);
  const sales = useList<any>(() => api('/inventory/sales-orders?pageSize=100'), []);
  const buys = useList<any>(() => api('/inventory/purchase-orders?pageSize=100'), []);
  const warehouses = (whs.data?.items ?? whs.data ?? []).map((w: any) => ({ value: w.id, label: w.name }));
  const openSales = (sales.data?.items ?? []).filter((o: any) => ['CONFIRMED', 'PARTIAL'].includes(o.status)).map((o: any) => ({ value: o.id, label: `${o.number} ${o.customer ?? ''}` }));
  const reload = () => { transit.reload(); back.reload(); sales.reload(); buys.reload(); };
  const run = async (fn: () => Promise<unknown>, done: string) => { setErr(''); setMsg(''); try { await fn(); setMsg(done); reload(); } catch (x) { setErr(errMsg(x)); } };
  const dropOrders = (buys.data?.items ?? []).filter((o: any) => o.salesOrderId && o.status === 'ORDERED');

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Fulfilment</h1>
      {canWrite && <div className="flex flex-wrap gap-2">
        <button className={btn} onClick={() => setModal({ kind: 'transfer' })}>Send stock to another warehouse</button>
        <button className={btn2} onClick={() => setModal({ kind: 'reserve' })}>Reserve for an order</button>
        <button className={btn2} onClick={() => setModal({ kind: 'drop' })}>Drop ship an order</button>
        {isAdmin && <button className={btn2} onClick={() => setModal({ kind: 'landed' })}>Add landed cost</button>}
      </div>}
      {msg && <p role="status" className="text-sm text-green-700">{msg}</p>}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}

      <section className="space-y-2"><h2 className="font-medium">Transfers</h2>
        <DataTable rows={transit.data} error={transit.error} empty="No transfers yet" columns={[
          { header: 'Number', cell: (r: any) => r.number }, { header: 'From', cell: (r: any) => r.from }, { header: 'To', cell: (r: any) => r.to },
          { header: 'Units', cell: (r: any) => r.units }, { header: 'Value', cell: (r: any) => inr(r.valuePaise) }, { header: 'Status', cell: (r: any) => r.status.replace('_', ' ') },
          { header: '', key: 'a', cell: (r: any) => canWrite && r.status === 'IN_TRANSIT' && <span className="space-x-2">
            <button className={btn2} onClick={() => run(() => post(`/inventory/transit/${r.id}/receive`), `${r.number} received`)}>Receive</button>
            <button className={btn2} onClick={() => run(() => post(`/inventory/transit/${r.id}/cancel`), `${r.number} returned to source`)}>Cancel</button></span> },
        ]} /></section>

      <section className="space-y-2"><h2 className="font-medium">Backorders</h2>
        <DataTable rows={back.data?.items ?? null} error={back.error} empty="Every confirmed order can be shipped" columns={[
          { header: 'Order', cell: (r: any) => r.number }, { header: 'Customer', cell: (r: any) => r.customer }, { header: 'Product', cell: (r: any) => `${r.sku} ${r.name}` },
          { header: 'Warehouse', cell: (r: any) => r.warehouse }, { header: 'Short', cell: (r: any) => r.short }, { header: 'On order from suppliers', cell: (r: any) => r.incoming },
        ]} /></section>

      {dropOrders.length > 0 && <section className="space-y-2"><h2 className="font-medium">Drop shipments awaiting delivery</h2>
        <ul className="space-y-1 text-sm">{dropOrders.map((o: any) => <li key={o.id} className="flex items-center gap-3"><span>{o.number} · {o.supplier}</span>
          {canWrite && <button className={btn2} onClick={() => run(() => post(`/inventory/purchase-orders/${o.id}/delivered`), `${o.number} marked delivered`)}>Delivered to customer</button>}</li>)}</ul></section>}

      {modal?.kind === 'transfer' && <FormModal title="Send stock" onClose={() => setModal(null)} submitLabel="Send"
        fields={[{ name: 'fromWarehouseId', label: 'From', type: 'select', required: true, options: warehouses }, { name: 'toWarehouseId', label: 'To', type: 'select', required: true, options: warehouses },
          { name: 'productId', label: 'Product', type: 'select', required: true, options: (products.data?.items ?? []).map((p: any) => ({ value: p.id, label: `${p.sku} ${p.name}` })) },
          { name: 'qty', label: 'Quantity', type: 'number', required: true }, { name: 'batchNo', label: 'Batch (if batch tracked)' }, { name: 'serials', label: 'Serial numbers, one per line', type: 'textarea' }]}
        onSubmit={async (v) => { await post('/inventory/transit', { fromWarehouseId: v.fromWarehouseId, toWarehouseId: v.toWarehouseId, lines: [{ productId: v.productId, qty: Number(v.qty), batchNo: v.batchNo, serialNos: v.serials?.split('\n').map((s) => s.trim()).filter(Boolean) }] }); reload(); }} />}
      {modal?.kind === 'reserve' && <FormModal title="Reserve stock" onClose={() => setModal(null)} submitLabel="Reserve"
        fields={[{ name: 'orderId', label: 'Sales order', type: 'select', required: true, options: openSales }, { name: 'mode', label: 'Action', type: 'select', required: true, options: [{ value: 'reserve', label: 'Reserve what is free' }, { value: 'release', label: 'Release reservation' }] }]}
        onSubmit={async (v) => { const r = await post(`/inventory/sales-orders/${v.orderId}/${v.mode}`); const short = (r.lines ?? []).reduce((n: number, l: any) => n + l.short, 0); setMsg(v.mode === 'release' ? 'Reservation released' : short ? `Reserved; ${short} unit(s) still short` : 'Fully reserved'); reload(); }} />}
      {modal?.kind === 'drop' && <FormModal title="Drop ship" onClose={() => setModal(null)} submitLabel="Order from supplier"
        fields={[{ name: 'orderId', label: 'Sales order', type: 'select', required: true, options: openSales }, { name: 'supplierId', label: 'Supplier', type: 'select', required: true, options: (suppliers.data?.items ?? []).map((s: any) => ({ value: s.id, label: s.name })) }, { name: 'cost', label: 'Unit cost (₹), applied to every line', type: 'number', required: true }]}
        onSubmit={async (v) => { const so = await api<any>(`/inventory/sales-orders/${v.orderId}`); await post(`/inventory/sales-orders/${v.orderId}/drop-ship`, { supplierId: v.supplierId, lines: so.lines.filter((l: any) => l.qty > l.fulfilledQty).map((l: any) => ({ lineId: l.id, qty: l.qty - l.fulfilledQty, unitCostPaise: Math.round(Number(v.cost) * 100) })) }); setMsg('Drop-ship purchase order created'); reload(); }} />}
      {modal?.kind === 'landed' && <FormModal title="Landed cost" onClose={() => setModal(null)}
        fields={[{ name: 'poId', label: 'Purchase order', type: 'select', required: true, options: (buys.data?.items ?? []).filter((o: any) => !o.salesOrderId && ['PARTIAL', 'RECEIVED'].includes(o.status)).map((o: any) => ({ value: o.id, label: `${o.number} ${o.supplier ?? ''}` })) },
          { name: 'amount', label: 'Freight, duty etc. (₹)', type: 'number', required: true }, { name: 'basis', label: 'Share out by', type: 'select', required: true, options: [{ value: 'VALUE', label: 'Value' }, { value: 'QUANTITY', label: 'Quantity' }] }, { name: 'note', label: 'Note' }]}
        onSubmit={async (v) => { await post(`/inventory/purchase-orders/${v.poId}/landed-costs`, { amountPaise: Math.round(Number(v.amount) * 100), basis: v.basis, note: v.note }); setMsg('Landed cost added'); reload(); }} />}
    </div>
  );
}
