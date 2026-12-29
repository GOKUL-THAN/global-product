'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, FormModal, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { todayISO } from '@/lib/format';
import { useTaxField } from '@/components/tax-field';

export default function PoBills() {
  const canWrite = useMe().permissions.includes('books.write'); const [po, setPo] = useState<any>(null);
  const { data, error, reload } = useList(() => api('/books/purchase-orders/unbilled'), []); const grni = useList(() => api('/books/reports/grni'), [po]);
  const tax = useTaxField();
  const today = todayISO();
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Bill from purchase orders</h1>
      <p className="text-sm text-muted">Goods you have received but not yet billed. Creating a bill clears the “Goods Received Not Billed” accrual instead of booking an expense. Bills use the purchase order price.</p>
      {grni.data && <p className="text-sm">Unbilled goods on purchase orders: <b>{inr(grni.data.purchaseOrderUnbilledPaise)}</b> · GRNI account balance: <b>{inr(grni.data.glBalancePaise)}</b>{grni.data.otherPaise !== 0 && <span className="text-faint"> (difference {inr(grni.data.otherPaise)}: stock received without a PO or manual postings)</span>}</p>}
      <DataTable rows={data ?? null} error={error} empty="Nothing to bill — all received goods are billed"
        columns={[{ header: 'Order', cell: (o: any) => o.number }, { header: 'Supplier', cell: (o: any) => o.supplier }, { header: 'Items to bill', cell: (o: any) => o.lines.filter((l: any) => l.billableQty > 0).map((l: any) => `${l.sku} × ${l.billableQty}`).join(', ') }, { header: 'Value (before GST)', cell: (o: any) => inr(o.billableValuePaise) },
          { header: '', cell: (o: any) => canWrite && <button className="text-accent-text" onClick={() => setPo(o)}>Create bill</button> }]} />
      {po && <FormModal title={`Bill ${po.number}`} submitLabel="Create draft bill" onClose={() => setPo(null)} initial={{ issueDate: today, dueDate: today }}
        onSubmit={async (v) => { const b = await post('/books/bills/from-po', { purchaseOrderId: po.id, vendorRef: v.vendorRef, issueDate: v.issueDate, dueDate: v.dueDate, taxCode: tax.gst ? undefined : v.taxCode }); reload(); location.assign(`/books/bills/${b.id}`); }}
        fields={[{ name: 'vendorRef', label: 'Vendor invoice number' }, { name: 'issueDate', label: 'Bill date', type: 'date', required: true }, { name: 'dueDate', label: 'Due date', type: 'date', required: true }, ...(tax.gst ? [] : [tax.field])]} />}
    </div>
  );
}
