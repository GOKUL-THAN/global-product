'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

type Dialog = { kind: 'new' } | { kind: 'low' } | { kind: 'reject'; id: string; number: string } | { kind: 'order'; id: string; number: string };

export default function PurchaseRequests() {
  const me = useMe();
  const canWrite = me.permissions.includes('inventory.write'); const canApprove = me.permissions.includes('inventory.admin');
  const { data, error, reload } = useList(() => api('/inventory/purchase-requests'), []);
  const whs = useList(() => api('/inventory/warehouses'), []);
  const prods = useList(() => api('/inventory/products?activeOnly=true&pageSize=100'), []);
  const suppliers = useList(() => api('/inventory/partners?kind=SUPPLIER&pageSize=100'), []);
  const [dialog, setDialog] = useState<Dialog | null>(null); const [msg, setMsg] = useState('');
  const warehouseField = { name: 'warehouseId', label: 'Deliver to', type: 'select' as const, required: true, options: (whs.data ?? []).filter((w: any) => w.isActive).map((w: any) => ({ value: w.id, label: `${w.code} – ${w.name}` })) };
  const act = async (path: string, body: object = {}) => { setMsg(''); try { await post(`/inventory/purchase-requests/${path}`, body); reload(); } catch (e) { setMsg(errMsg(e)); } };
  const close = () => setDialog(null);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Purchase requests</h1>
        {canWrite && <div className="flex gap-2"><button className={btn2} onClick={() => setDialog({ kind: 'low' })}>Request low stock</button><button className={btn} onClick={() => setDialog({ kind: 'new' })}>New request</button></div>}
      </div>
      <p className="text-sm text-slate-600">A request is approved first, then turned into a draft purchase order.</p>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <DataTable rows={data?.items ?? null} error={error} empty="No purchase requests yet"
        columns={[
          { header: 'Number', cell: (r: any) => r.number },
          { header: 'Items', cell: (r: any) => <ul>{r.lines.map((l: any) => <li key={l.id}>{l.qty} × {l.sku} {l.productName}</li>)}</ul> },
          { header: 'Estimate', cell: (r: any) => inr(r.totalPaise) },
          { header: 'Requested by', cell: (r: any) => <>{r.requestedBy}{r.reason && <div className="text-xs text-slate-500">{r.reason}</div>}</> },
          { header: 'Status', cell: (r: any) => <>{r.status}{r.decidedBy && <div className="text-xs text-slate-500">{r.decidedBy}{r.decisionNote ? `: ${r.decisionNote}` : ''}</div>}</> },
          { header: '', cell: (r: any) => (
            <div className="flex flex-wrap gap-2">
              {r.status === 'SUBMITTED' && canApprove && <><button className={btn} onClick={() => act(`${r.id}/approve`)}>Approve</button><button className={btn2} onClick={() => setDialog({ kind: 'reject', id: r.id, number: r.number })}>Reject</button></>}
              {r.status === 'APPROVED' && canWrite && <button className={btn} onClick={() => setDialog({ kind: 'order', id: r.id, number: r.number })}>Create order</button>}
              {['SUBMITTED', 'APPROVED'].includes(r.status) && canWrite && (canApprove || r.requestedById === me.user.id) && <button className="text-red-600" onClick={() => confirm(`Cancel ${r.number}?`) && act(`${r.id}/cancel`)}>Cancel request</button>}
              {r.purchaseOrderId && <Link className="text-indigo-600" href={`/inventory/orders/purchase/${r.purchaseOrderId}`}>View order</Link>}
            </div>) },
        ]} />
      {dialog?.kind === 'new' && <FormModal title="New purchase request" submitLabel="Send for approval" onClose={close}
        onSubmit={async (v) => { await post('/inventory/purchase-requests', { warehouseId: v.warehouseId, reason: v.reason, lines: [{ productId: v.productId, qty: Number(v.qty) }] }); reload(); }}
        fields={[warehouseField, { name: 'productId', label: 'Product', type: 'select', required: true, options: (prods.data?.items ?? []).map((p: any) => ({ value: p.id, label: `${p.sku} – ${p.name}` })) }, { name: 'qty', label: 'Quantity', type: 'number', required: true }, { name: 'reason', label: 'Why is it needed?' }]} />}
      {dialog?.kind === 'low' && <FormModal title="Request everything low on stock" submitLabel="Send for approval" onClose={close}
        onSubmit={async (v) => { await post('/inventory/purchase-requests/from-low-stock', { warehouseId: v.warehouseId }); reload(); }} fields={[warehouseField]} />}
      {dialog?.kind === 'reject' && <FormModal title={`Reject ${dialog.number}`} submitLabel="Reject" onClose={close}
        onSubmit={async (v) => { await post(`/inventory/purchase-requests/${dialog.id}/reject`, { note: v.note }); reload(); }} fields={[{ name: 'note', label: 'Reason', required: true }]} />}
      {dialog?.kind === 'order' && <FormModal title={`Order ${dialog.number}`} submitLabel="Create draft order" onClose={close}
        onSubmit={async (v) => { await post(`/inventory/purchase-requests/${dialog.id}/order`, v); reload(); }}
        fields={[{ name: 'supplierId', label: 'Supplier', type: 'select', required: true, options: (suppliers.data?.items ?? []).map((s: any) => ({ value: s.id, label: s.name })) }, { name: 'expectedDate', label: 'Expected date', type: 'date' }]} />}
    </div>
  );
}
