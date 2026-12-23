'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function StockTakes() {
  const me = useMe(); const canWrite = me.permissions.includes('inventory.write'); const isAdmin = me.permissions.includes('inventory.admin');
  const list = useList<any>(() => api('/inventory/stock-takes'), []); const whs = useList<any[]>(() => api('/inventory/warehouses'), []);
  const [creating, setCreating] = useState(false); const [id, setId] = useState('');
  const wh = (w: string) => whs.data?.find((x) => x.id === w)?.name ?? w;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Stock takes</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New count</button>}</div>
      <p className="text-sm text-slate-600">Count what is on the shelf; posting adjusts the differences. Batch and serial tracked items are adjusted individually from Stock.</p>
      <DataTable rows={list.data?.items ?? null} error={list.error} empty="No stock takes"
        columns={[{ header: 'Started', cell: (t: any) => new Date(t.createdAt).toLocaleString() }, { header: 'Warehouse', cell: (t: any) => wh(t.warehouseId) }, { header: 'Products', cell: (t: any) => t._count.lines }, { header: 'Status', cell: (t: any) => t.status },
          { header: '', cell: (t: any) => <button className="text-indigo-600" onClick={() => setId(t.id)}>Open</button> }]} />
      {id && <Count key={id} id={id} canWrite={canWrite} isAdmin={isAdmin} onChange={list.reload} />}
      {creating && <FormModal title="New stock take" onClose={() => setCreating(false)} onSubmit={async (v) => { const t = await post('/inventory/stock-takes', v); setId(t.id); list.reload(); }}
        fields={[{ name: 'warehouseId', label: 'Warehouse', type: 'select', required: true, options: (whs.data ?? []).map((w) => ({ value: w.id, label: w.name })) }, { name: 'note', label: 'Note' }]} />}
    </div>
  );
}

function Count({ id, canWrite, isAdmin, onChange }: { id: string; canWrite: boolean; isAdmin: boolean; onChange: () => void }) {
  const { data: t, error, reload } = useList<any>(() => api(`/inventory/stock-takes/${id}`), [id]);
  const [vals, setVals] = useState<Record<string, string>>({}); const [msg, setMsg] = useState('');
  if (error) return <p role="alert" className="text-red-600">{error}</p>; if (!t) return <p className="text-slate-500">Loading…</p>;
  const open = t.status === 'DRAFT';
  async function save() {
    const lines = Object.entries(vals).filter(([, v]) => v !== '').map(([productId, v]) => ({ productId, countedQty: Number(v) }));
    if (lines.length) await api(`/inventory/stock-takes/${id}/counts`, { method: 'PUT', body: JSON.stringify({ lines }) });
    setVals({});
  }
  const run = async (fn: () => Promise<string>) => { setMsg(''); try { setMsg(await fn()); reload(); onChange(); } catch (e) { setMsg(errMsg(e)); } };
  return (
    <section className="space-y-2 rounded-lg bg-white p-4 ring-1 ring-slate-200">
      <table className="w-full text-sm"><thead><tr className="text-left text-slate-500"><th>SKU</th><th>Product</th><th className="text-right">Expected</th><th className="text-right">Counted</th><th className="text-right">Difference</th></tr></thead>
        <tbody>{t.lines.map((l: any) => <tr key={l.productId} className="border-t"><td className="py-1">{l.sku}</td><td>{l.name}</td><td className="text-right">{l.expectedQty}</td>
          <td className="text-right">{open && canWrite ? <input aria-label={`Counted ${l.sku}`} type="number" min={0} className={inputCls + ' w-24 text-right'} value={vals[l.productId] ?? l.countedQty ?? ''} onChange={(e) => setVals({ ...vals, [l.productId]: e.target.value })} /> : l.countedQty ?? '—'}</td>
          <td className="text-right">{l.difference ?? '—'}</td></tr>)}</tbody></table>
      {open && canWrite && <div className="flex gap-2"><button className={btn2} onClick={() => run(async () => { await save(); return 'Counts saved.'; })}>Save counts</button>
        {isAdmin && <button className={btn} onClick={() => confirm('Post the differences to stock?') && run(async () => { await save(); const r = await post(`/inventory/stock-takes/${id}/post`); return `Posted ${r.adjusted} adjustment(s).`; })}>Post differences</button>}
        <button className={btn2} onClick={() => run(async () => { await post(`/inventory/stock-takes/${id}/cancel`); return 'Cancelled.'; })}>Cancel count</button></div>}
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </section>
  );
}
