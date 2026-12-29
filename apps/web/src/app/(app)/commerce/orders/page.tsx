'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Orders() {
  const me = useMe(); const canWrite = me.permissions.includes('commerce.write'); const canAccept = canWrite && me.permissions.includes('inventory.write');
  const list = useList(() => api('/commerce/orders'), []); const [rejecting, setRejecting] = useState(''); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  return (
    <div className="space-y-4">
      <Link href="/commerce" className="text-sm text-indigo-600">← Online store</Link>
      <h1 className="text-2xl font-semibold">Online orders</h1>
      <p className="text-sm text-slate-600">Payment is not collected online. Accepting an order creates a sales order in Inventory; ship it there.</p>
      {msg && <p role="status" className="text-sm text-green-700">{msg}</p>}{err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <DataTable rows={list.data} error={list.error} loading empty="No orders yet" columns={[
        { header: 'Order', cell: (o: any) => o.code }, { header: 'Customer', cell: (o: any) => <div>{o.customerName}<div className="text-xs text-slate-500">{o.email} · {o.phone}</div><div className="text-xs text-slate-500">{o.address}</div></div> },
        { header: 'Items', cell: (o: any) => o.lines.map((l: any) => `${l.quantity} × ${l.title}`).join(', ') }, { header: 'Total', cell: (o: any) => inr(o.totalPaise) }, { header: 'Progress', cell: (o: any) => o.progress.replace('_', ' ') },
        { header: '', cell: (o: any) => o.status === 'NEW' ? <div className="flex gap-2">
          {canAccept && <button className={btn} onClick={async () => { setErr(''); setMsg(''); try { const r = await post(`/commerce/orders/${o.id}/decision`, { action: 'accept' }); setMsg(`${o.code} accepted as sales order ${r.salesOrderNumber}`); list.reload(); } catch (e) { setErr(errMsg(e)); } }}>Accept</button>}
          {canWrite && <button className={btn2} onClick={() => setRejecting(o.id)}>Reject</button>}</div>
          : o.returnStatus === 'REQUESTED' && canWrite ? <div className="space-y-1"><p className="text-xs text-amber-700">Return requested: {o.returnReason}</p><div className="flex gap-2">{(['approve', 'reject'] as const).map((a) => <button key={a} className={btn2} onClick={async () => { setErr(''); try { await post(`/commerce/orders/${o.id}/return`, { action: a }); list.reload(); } catch (e) { setErr(errMsg(e)); } }}>{a === 'approve' ? 'Approve return' : 'Decline'}</button>)}</div></div>
          : o.salesOrderId ? <Link className="text-indigo-600" href="/inventory/orders/sales">Sales orders</Link> : null }]} />
      {rejecting && <FormModal title="Reject order" submitLabel="Reject" onClose={() => setRejecting('')} onSubmit={async (v) => { await post(`/commerce/orders/${rejecting}/decision`, { action: 'reject', reason: v.reason }); list.reload(); }} fields={[{ name: 'reason', label: 'Reason', type: 'textarea', required: true }]} />}
    </div>
  );
}
