'use client';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inr, inputCls, Modal, useList } from '@/components/ui';
import { kindInfo } from '@/lib/inv-orders';
import { useMe } from '@/lib/me';

type Mode = 'receive' | 'return';
export default function OrderDetail() {
  const { kind, id } = useParams<{ kind: string; id: string }>(); const k = kindInfo(kind); const purchase = kind === 'purchase';
  const canWrite = useMe().permissions.includes('inventory.write');
  const { data: o, error, reload } = useList(() => api(`/inventory/${k.api}/${id}`), [id]);
  const prods = useList(() => api('/inventory/products?pageSize=100'), []);
  const [mode, setMode] = useState<Mode | null>(null); const [err, setErr] = useState('');
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!o) return <p className="text-slate-500">Loading…</p>;
  const prod = (pid: string) => prods.data?.items.find((p: any) => p.id === pid);
  const act = async (path: string) => { setErr(''); try { await post(`/inventory/${k.api}/${id}/${path}`); reload(); } catch (e) { setErr(errMsg(e)); } };
  const draft = o.status === 'DRAFT';
  const open = purchase ? ['ORDERED', 'PARTIAL'].includes(o.status) : ['CONFIRMED', 'PARTIAL'].includes(o.status);
  const done = (l: any) => (purchase ? l.receivedQty : l.fulfilledQty);
  const ret = (l: any) => l.returnedQty;
  const hasMoved = o.lines.some((l: any) => done(l) > 0);
  const price = (l: any) => Number(purchase ? l.unitCostPaise : l.unitPricePaise);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{o.number ?? `${purchase ? 'Purchase' : 'Sales'} order`} <span className="text-base font-normal text-slate-500">({o.status})</span></h1>
        {canWrite && <div className="flex gap-2">
          {draft && <button className={btn} onClick={() => act(purchase ? 'place' : 'confirm')}>{purchase ? 'Place order' : 'Confirm order'}</button>}
          {open && <button className={btn} onClick={() => setMode('receive')}>{purchase ? 'Receive goods' : 'Ship goods'}</button>}
          {hasMoved && <button className={btn2} onClick={() => setMode('return')}>{purchase ? 'Return to supplier' : 'Customer return'}</button>}
          {['DRAFT', 'ORDERED', 'CONFIRMED'].includes(o.status) && !hasMoved && <button className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600" onClick={() => { if (confirm('Cancel this order?')) act('cancel'); }}>Cancel order</button>}
        </div>}</div>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <table className="w-full max-w-3xl rounded-lg bg-white text-sm ring-1 ring-slate-200"><thead className="text-left text-slate-500"><tr><th className="p-2">Product</th><th>Ordered</th><th>{purchase ? 'Received' : 'Shipped'}</th><th>Returned</th><th className="text-right">{purchase ? 'Unit cost' : 'Unit price'}</th><th className="pr-2 text-right">Line total</th></tr></thead>
        <tbody>{o.lines.map((l: any) => <tr key={l.id} className="border-t"><td className="p-2">{prod(l.productId)?.sku ?? '…'} {prod(l.productId)?.name}</td><td>{l.qty}</td><td>{done(l)}</td><td>{ret(l)}</td><td className="text-right">{inr(price(l))}</td><td className="pr-2 text-right">{inr(price(l) * l.qty)}</td></tr>)}
          <tr className="border-t font-semibold"><td className="p-2" colSpan={5}>Total</td><td className="pr-2 text-right">{inr(o.lines.reduce((s: number, l: any) => s + price(l) * l.qty, 0))}</td></tr></tbody></table>
      {mode && <MoveModal order={o} purchase={purchase} mode={mode} prod={prod} onClose={() => setMode(null)} onDone={reload} api_={`/inventory/${k.api}/${id}/${mode === 'receive' ? (purchase ? 'receive' : 'fulfil') : 'return'}`} />}
    </div>
  );
}

function MoveModal({ order, purchase, mode, prod, onClose, onDone, api_ }: { order: any; purchase: boolean; mode: Mode; prod: (id: string) => any; onClose: () => void; onDone: () => void; api_: string }) {
  const [rows, setRows] = useState<Record<string, { qty: string; batchNo: string; expiryDate: string; serialNos: string }>>({}); const [err, setErr] = useState('');
  const set = (id: string, f: string, v: string) => setRows({ ...rows, [id]: { ...(rows[id] ?? { qty: '', batchNo: '', expiryDate: '', serialNos: '' }), [f]: v } });
  const max = (l: any) => (mode === 'receive' ? l.qty - (purchase ? l.receivedQty : l.fulfilledQty) : (purchase ? l.receivedQty : l.fulfilledQty) - l.returnedQty);
  const lines = order.lines.filter((l: any) => max(l) > 0);
  async function submit() {
    setErr('');
    const body = lines.filter((l: any) => Number(rows[l.id]?.qty) > 0).map((l: any) => { const r = rows[l.id]; return { lineId: l.id, qty: Number(r.qty), batchNo: r.batchNo || undefined, expiryDate: r.expiryDate || undefined, serialNos: r.serialNos ? r.serialNos.split(/[\s,]+/).filter(Boolean) : undefined }; });
    if (!body.length) return setErr('Enter a quantity for at least one line');
    try { await post(api_, { lines: body }); onDone(); onClose(); } catch (e) { setErr(errMsg(e)); }
  }
  const title = mode === 'receive' ? (purchase ? 'Receive goods' : 'Ship goods') : purchase ? 'Return to supplier' : 'Customer return';
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3 text-sm">{lines.map((l: any) => { const p = prod(l.productId); const showBatch = p?.tracking === 'BATCH'; return (
        <div key={l.id} className="rounded border border-slate-200 p-2"><p className="font-medium">{p?.sku} {p?.name} <span className="font-normal text-slate-500">(up to {max(l)})</span></p>
          <div className="mt-1 flex flex-wrap gap-1">
            <input aria-label={`Quantity ${p?.sku}`} type="number" min="0" max={max(l)} placeholder="Qty" value={rows[l.id]?.qty ?? ''} onChange={(e) => set(l.id, 'qty', e.target.value)} className={inputCls + ' w-24'} />
            {showBatch && <input aria-label={`Batch ${p?.sku}`} placeholder={mode === 'receive' && purchase ? 'Batch no' : 'Batch no (optional)'} value={rows[l.id]?.batchNo ?? ''} onChange={(e) => set(l.id, 'batchNo', e.target.value)} className={inputCls + ' w-32'} />}
            {showBatch && (mode === 'receive' && purchase || !purchase && mode === 'return') && <input aria-label={`Expiry ${p?.sku}`} type="date" value={rows[l.id]?.expiryDate ?? ''} onChange={(e) => set(l.id, 'expiryDate', e.target.value)} className={inputCls + ' w-40'} />}
            {p?.tracking === 'SERIAL' && <textarea aria-label={`Serials ${p?.sku}`} rows={2} placeholder="Serial numbers" value={rows[l.id]?.serialNos ?? ''} onChange={(e) => set(l.id, 'serialNos', e.target.value)} className={inputCls} />}</div></div>); })}
        {err && <p role="alert" className="text-red-600">{err}</p>}</div>
      <div className="mt-3 flex justify-end gap-2"><button className={btn2} onClick={onClose}>Cancel</button><button className={btn} onClick={submit}>Confirm</button></div>
    </Modal>
  );
}
