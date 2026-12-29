'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, inr, Modal, useList, ErrorNote } from '@/components/ui';
import { kindInfo } from '@/lib/inv-orders';
import { useMe } from '@/lib/me';

export default function Orders() {
  const kind = useParams<{ kind: string }>().kind; const k = kindInfo(kind);
  const canWrite = useMe().permissions.includes('inventory.write');
  const [page, setPage] = useState(1); const [status, setStatus] = useState(''); const [creating, setCreating] = useState(false);
  const { data, error, reload } = useList(() => api(`/inventory/${k.api}?page=${page}&pageSize=15${status ? `&status=${status}` : ''}`), [kind, page, status]);
  const label = (o: any) => (o.supplier ?? o.customer);
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{k.title}</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New {kind === 'purchase' ? 'purchase' : 'sales'} order</button>}</div>
      <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={inputCls + ' max-w-[12rem]'}><option value="">All statuses</option>{(kind === 'purchase' ? ['DRAFT', 'ORDERED', 'PARTIAL', 'RECEIVED', 'CANCELLED'] : ['DRAFT', 'CONFIRMED', 'PARTIAL', 'FULFILLED', 'CANCELLED']).map((s) => <option key={s}>{s}</option>)}</select>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage}
        columns={[{ header: 'Number', cell: (o: any) => <Link className="text-accent-text" href={`/inventory/orders/${kind}/${o.id}`}>{o.number ?? '(draft)'}</Link> }, { header: k.partner[0].toUpperCase() + k.partner.slice(1), cell: label }, { header: 'Status', cell: (o: any) => o.status }, { header: 'Lines', cell: (o: any) => o.lines.length }, { header: 'Total', cell: (o: any) => inr(o.totalPaise) }]} />
      {creating && <NewOrder kind={kind} onClose={() => setCreating(false)} onDone={reload} />}
    </div>
  );
}

function NewOrder({ kind, onClose, onDone }: { kind: string; onClose: () => void; onDone: () => void }) {
  const k = kindInfo(kind);
  const partners = useList(() => api(`/inventory/partners?kind=${k.partnerKind}&pageSize=100`), []);
  const whs = useList(() => api('/inventory/warehouses'), []);
  const prods = useList(() => api('/inventory/products?activeOnly=true&pageSize=100'), []);
  const [partner, setPartner] = useState(''); const [wh, setWh] = useState(''); const [err, setErr] = useState('');
  const [lines, setLines] = useState([{ productId: '', qty: '1', price: '' }]);
  const upd = (i: number, f: string, v: string) => setLines(lines.map((l, j) => (j === i ? { ...l, [f]: v } : l)));
  const pick = (i: number, id: string) => { const p = prods.data?.items.find((x: any) => x.id === id); setLines(lines.map((l, j) => (j === i ? { ...l, productId: id, price: p ? String((kind === 'purchase' ? p.costPaise : p.sellPaise) / 100) : l.price } : l))); };
  const total = lines.reduce((s, l) => s + Math.round(Number(l.price || 0) * 100) * Number(l.qty || 0), 0);
  async function save() {
    setErr('');
    try { await post(`/inventory/${k.api}`, { [k.partnerField]: partner, warehouseId: wh, lines: lines.map((l) => ({ productId: l.productId, qty: Number(l.qty), [k.priceField]: Math.round(Number(l.price) * 100) })) }); onDone(); onClose(); } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <Modal title={`New ${kind === 'purchase' ? 'purchase' : 'sales'} order`} onClose={onClose}>
      <div className="space-y-2 text-sm">
        <label className="block">{k.partner[0].toUpperCase() + k.partner.slice(1)} *<select aria-label={k.partner} value={partner} onChange={(e) => setPartner(e.target.value)} className={inputCls}><option value="">Choose…</option>{(partners.data?.items ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="block">Warehouse *<select aria-label="Warehouse" value={wh} onChange={(e) => setWh(e.target.value)} className={inputCls}><option value="">Choose…</option>{(whs.data ?? []).filter((w: any) => w.isActive).map((w: any) => <option key={w.id} value={w.id}>{w.code} – {w.name}</option>)}</select></label>
        {lines.map((l, i) => <div key={i} className="flex gap-1">
          <select aria-label={`Product ${i + 1}`} value={l.productId} onChange={(e) => pick(i, e.target.value)} className={inputCls + ' min-w-0'}><option value="">Product…</option>{(prods.data?.items ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.sku} – {p.name}</option>)}</select>
          <input aria-label={`Quantity ${i + 1}`} type="number" min="1" value={l.qty} onChange={(e) => upd(i, 'qty', e.target.value)} className={inputCls + ' w-20 min-w-0'} />
          <input aria-label={`${k.priceLabel} ${i + 1}`} type="number" min="0" step="0.01" placeholder="₹" value={l.price} onChange={(e) => upd(i, 'price', e.target.value)} className={inputCls + ' w-28 min-w-0'} /></div>)}
        <button type="button" className={btn2} onClick={() => setLines([...lines, { productId: '', qty: '1', price: '' }])}>+ Line</button>
        <p>Total {inr(total)}</p><ErrorNote>{err}</ErrorNote></div>
      <div className="mt-3 flex justify-end gap-2"><button className={btn2} onClick={onClose}>Cancel</button><button className={btn} disabled={!partner || !wh || lines.some((l) => !l.productId || !(Number(l.qty) > 0) || l.price === '')} onClick={save}>Save draft</button></div>
    </Modal>
  );
}
