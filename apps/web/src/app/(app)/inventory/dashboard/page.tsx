'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { inr, Kpi, useList } from '@/components/ui';

export default function InventoryDashboard() {
  const { data: d, error } = useList(() => api('/inventory/dashboard'), []);
  const low = useList(() => api('/inventory/reports/reorder'), []);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!d) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-6"><h1 className="text-2xl font-semibold">Inventory dashboard</h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi label="Active products" value={d.activeProducts} /><Kpi label="Units on hand" value={d.unitsOnHand} /><Kpi label="Stock value" value={inr(d.stockValuePaise)} /><Kpi label="Low-stock products" value={d.lowStockProducts} />
        <Kpi label="Open purchase orders" value={d.openPurchaseOrders} /><Kpi label="Open sales orders" value={d.openSalesOrders} /><Kpi label="Batches expiring ≤30d" value={d.expiringBatches} /></section>
      <section className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-2 font-medium">Needs reordering</h2>
        {!low.data?.items.length ? <p className="text-sm text-slate-500">Nothing is below its reorder level.</p> :
          <ul className="space-y-1 text-sm">{low.data.items.map((r: any) => <li key={r.id} className="flex justify-between"><span>{r.sku} · {r.name}</span><span>{r.onHand} on hand (reorder at {r.reorderLevel})</span></li>)}</ul>}
        <Link href="/inventory/reports" className="mt-2 inline-block text-sm text-indigo-600">Open reports →</Link></section>
    </div>
  );
}
