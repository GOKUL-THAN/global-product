'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, inputCls, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

const REPORTS = [['valuation', 'Stock valuation'], ['reorder', 'Reorder (low stock)'], ['expiring', 'Expiring batches']] as const;
export default function Reports() {
  const canWrite = useMe().permissions.includes('inventory.write');
  const [rep, setRep] = useState<string>('valuation'); const [wh, setWh] = useState(''); const [days, setDays] = useState('30'); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const whs = useList(() => api('/inventory/warehouses'), []);
  const sup = useList(() => api('/inventory/partners?kind=SUPPLIER&pageSize=100'), []);
  const qs = rep === 'valuation' && wh ? `?warehouseId=${wh}` : rep === 'expiring' ? `?days=${days || 30}` : '';
  const { data: res, error } = useList(() => api(`/inventory/reports/${rep}${qs}`).then((data) => ({ rep, data })), [rep, wh, days]);
  const d = res && res.rep === rep ? res.data : null;
  async function makePo(r: any) {
    setMsg(''); setErr('');
    const s = sup.data?.items[0]; const w = (whs.data ?? []).find((x: any) => x.isActive);
    if (!s || !w) return setErr('Create a supplier and a warehouse first.');
    try { const po = await post('/inventory/reorder/purchase-order', { supplierId: s.id, warehouseId: w.id, productIds: [r.id] }); setMsg(`Draft purchase order created for ${r.sku} (supplier ${s.name}). Open Purchase orders to review it.`); void po; } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Inventory reports</h1>
      <div className="flex flex-wrap gap-2"><select aria-label="Report" value={rep} onChange={(e) => setRep(e.target.value)} className={inputCls + ' max-w-[14rem]'}>{REPORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        {rep === 'valuation' && <select aria-label="Warehouse" value={wh} onChange={(e) => setWh(e.target.value)} className={inputCls + ' max-w-[14rem]'}><option value="">All warehouses</option>{(whs.data ?? []).map((w: any) => <option key={w.id} value={w.id}>{w.code}</option>)}</select>}
        {rep === 'expiring' && <input aria-label="Within days" type="number" min="1" max="365" value={days} onChange={(e) => setDays(e.target.value)} className={inputCls + ' max-w-[8rem]'} />}</div>
      {(error || err) && <p role="alert" className="text-red-600">{error || err}</p>}{msg && <p role="status" className="text-green-700">{msg}</p>}
      {d && <div className="max-w-4xl rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200"><table className="w-full"><tbody>
        {rep === 'valuation' && <><tr className="text-left text-slate-500"><th>SKU</th><th>Name</th><th>Warehouse</th><th className="text-right">Qty</th><th className="text-right">Avg cost</th><th className="text-right">Value</th></tr>
          {d.rows.map((r: any, i: number) => <tr key={i}><td className="py-1">{r.sku}</td><td>{r.name}</td><td>{r.warehouse}</td><td className="text-right">{r.qty}</td><td className="text-right">{inr(r.avgCostPaise)}</td><td className="text-right">{inr(r.valuePaise)}</td></tr>)}
          <tr className="border-t font-semibold"><td colSpan={3}>Total ({d.method})</td><td className="text-right">{d.totalQty}</td><td /><td className="text-right">{inr(d.totalValuePaise)}</td></tr></>}
        {rep === 'reorder' && <><tr className="text-left text-slate-500"><th>SKU</th><th>Name</th><th className="text-right">On hand</th><th className="text-right">Reorder level</th><th className="text-right">Suggested qty</th><th /></tr>
          {d.items.map((r: any) => <tr key={r.id}><td className="py-1">{r.sku}</td><td>{r.name}</td><td className="text-right">{r.onHand}</td><td className="text-right">{r.reorderLevel}</td><td className="text-right">{r.suggestedQty}</td><td className="text-right">{canWrite && r.reorderQty > 0 && <button className={btn} onClick={() => makePo(r)}>Create PO</button>}</td></tr>)}
          {!d.items.length && <tr><td className="py-2 text-slate-500">Nothing is below its reorder level.</td></tr>}</>}
        {rep === 'expiring' && <><tr className="text-left text-slate-500"><th>SKU</th><th>Name</th><th>Batch</th><th>Warehouse</th><th>Expiry</th><th className="text-right">Qty</th></tr>
          {d.items.map((r: any, i: number) => <tr key={i}><td className="py-1">{r.sku}</td><td>{r.name}</td><td>{r.batchNo}</td><td>{r.warehouse}</td><td>{String(r.expiryDate).slice(0, 10)} {r.expired && <span className="ml-1 rounded bg-red-100 px-1 text-red-700">expired</span>}</td><td className="text-right">{r.qty}</td></tr>)}
          {!d.items.length && <tr><td className="py-2 text-slate-500">No batches expire within {d.days} days.</td></tr>}</>}
      </tbody></table></div>}
    </div>
  );
}
