'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { Badge, btn, btn2, card, Empty, errMsg, ErrorNote, inputCls, inr, Loading, Modal, useList } from '@/components/ui';

const SECTIONS = [
  { key: 'crm', title: 'CRM', list: 'Deals', href: (id: string) => `/crm/deals/${id}` },
  { key: 'books', title: 'Books', list: 'Invoices', href: () => '/books/invoices' },
  { key: 'inventory', title: 'Inventory', list: 'Sales orders', href: () => '/inventory/orders/sales' },
  { key: 'desk', title: 'Desk', list: 'Tickets', href: (id: string) => `/desk/tickets/${id}` },
  { key: 'commerce', title: 'Commerce', list: 'Online orders', href: () => '/commerce/orders' },
] as const;
const KIND: Record<string, string> = { CRM_ACCOUNT: 'Account', CRM_CONTACT: 'Contact', CRM_LEAD: 'Lead', BOOKS_PARTY: 'Books customer', INV_PARTNER: 'Inventory customer', COM_SHOPPER: 'Shopper account' };
const recordHref = (r: any) => ({ CRM_ACCOUNT: `/crm/accounts/${r.key}`, CRM_CONTACT: `/crm/contacts/${r.key}`, CRM_LEAD: `/crm/leads/${r.key}`, BOOKS_PARTY: '/books/customers', INV_PARTNER: '/inventory/partners' } as Record<string, string>)[r.type];

/** Search for another customer and pick it. */
function Pick({ title, exclude, onPick, onClose }: { title: string; exclude: string; onPick: (c: any) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const { data, error } = useList<any>(() => api(`/customers?pageSize=10&q=${encodeURIComponent(q)}`), [q]);
  return (
    <Modal title={title} onClose={onClose}>
      <input aria-label="Find customer" placeholder="Search name, email, phone" value={q} onChange={(e) => setQ(e.target.value)} className={inputCls} />
      <ErrorNote>{error}</ErrorNote>
      {!data ? <Loading /> : <ul className="mt-2 text-sm">{data.items.filter((c: any) => c.id !== exclude).map((c: any) => <li key={c.id}><button type="button" className="w-full break-words rounded px-2 py-1.5 text-left hover:bg-subtle" onClick={() => onPick(c)}>{c.name || 'Unnamed'}<span className="text-faint"> {c.email ?? c.phone ?? ''}</span></button></li>)}</ul>}
    </Modal>
  );
}

export default function Customer() {
  const { id } = useParams<{ id: string }>(); const router = useRouter();
  const { data, error, reload } = useList<any>(() => api(`/customers/${id}`), [id]);
  const [merging, setMerging] = useState(false); const [moving, setMoving] = useState<any>(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const run = async (fn: () => Promise<unknown>, done: string) => { setErr(''); setMsg(''); try { await fn(); setMsg(done); reload(); } catch (e) { setErr(errMsg(e)); } };
  if (error) return <div className="space-y-3"><Link href="/customers" className="text-sm text-accent-text">← Customers</Link><ErrorNote>{error}</ErrorNote></div>;
  if (!data) return <Loading />;
  const records = SECTIONS.reduce((n, s) => n + (data.sections[s.key]?.records.length ?? 0), 0);
  return (
    <div className="space-y-4">
      <Link href="/customers" className="text-sm text-accent-text">← Customers</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 break-words"><h1 className="text-2xl font-semibold">{data.name || data.email || 'Unnamed'}</h1><p className="text-sm text-faint">{[data.email, data.phone].filter(Boolean).join(' · ')}</p></div>
        {data.canManage && <button className={btn} onClick={() => setMerging(true)}>Merge another customer</button>}
      </div>
      {msg && <p role="status" className="text-sm text-success">{msg}</p>}<ErrorNote>{err}</ErrorNote>
      {!!data.sharedEmails.length && <p className="rounded-md bg-warn-soft p-2 text-sm text-warn">{data.sharedEmails.join(', ')} is also used by another customer, so some tickets or orders may appear under both.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {SECTIONS.filter((s) => data.sections[s.key]).map((s) => {
          const sec = data.sections[s.key];
          return (
            <section key={s.key} aria-label={s.title} className={`${card} min-w-0 space-y-3 break-words p-4 text-sm`}>
              <h2 className="font-medium">{s.title}</h2>
              {s.key === 'books' && <p>Outstanding: <span className="font-medium">{inr(Number(sec.outstandingPaise))}</span></p>}
              {!!sec.records.length && <ul className="space-y-1">{sec.records.map((r: any) => (
                <li key={`${r.type}${r.key}`} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0">{recordHref(r) ? <Link className="text-accent-text" href={recordHref(r)}>{r.name}</Link> : r.name} <Badge>{KIND[r.type]}</Badge></span>
                  {data.canManage && records > 1 && <span className="space-x-3">
                    <button type="button" className="text-accent-text" aria-label={`Move ${r.name} to another customer`} onClick={() => setMoving(r)}>Move</button>
                    <button type="button" className="text-accent-text" aria-label={`Separate ${r.name}`} onClick={() => confirm(`Make ${r.name} a separate customer?`) && run(() => post(`/customers/${data.id}/unlink`, { type: r.type, key: r.key }), 'Record separated')}>Separate</button>
                  </span>}
                </li>))}</ul>}
              <h3 className="text-xs text-faint">{s.list} ({sec.total}{sec.total > sec.items.length ? `, latest ${sec.items.length} shown` : ''})</h3>
              {!sec.items.length ? <Empty>None yet</Empty> : <ul className="divide-y divide-line">{sec.items.map((i: any) => (
                <li key={i.id} className="flex flex-wrap justify-between gap-2 py-1">
                  <Link className="min-w-0 text-accent-text" href={s.href(i.id)}>{i.title}</Link>
                  <span className="text-faint">{i.status.replace('_', ' ')}{i.amountPaise !== undefined && ` · ${inr(Number(i.amountPaise))}`} · {String(i.date).slice(0, 10)}</span>
                </li>))}</ul>}
            </section>
          );
        })}
      </div>
      {!!data.merges.length && <section aria-label="Merge history" className={`${card} p-4 text-sm`}><h2 className="mb-2 font-medium">Merge history</h2>
        <ul className="space-y-1">{data.merges.map((m: any) => <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
          <span>Merged by {m.by} on {m.createdAt.slice(0, 10)}{m.undoneAt && ' (undone)'}</span>
          {m.canUndo && <button type="button" className={btn2} onClick={() => run(() => post(`/customers/merges/${m.id}/undo`), 'Merge undone')}>Undo</button>}</li>)}</ul></section>}
      {merging && <Pick title="Merge another customer into this one" exclude={data.id} onClose={() => setMerging(false)}
        onPick={(c) => { setMerging(false); if (confirm(`Merge ${c.name || 'this customer'} into ${data.name || 'the current customer'}? You can undo this later.`)) run(() => post('/customers/merge', { survivorId: data.id, mergedId: c.id }), 'Customers merged'); }} />}
      {moving && <Pick title={`Move ${moving.name} to`} exclude={data.id} onClose={() => setMoving(null)}
        onPick={(c) => { setMoving(null); run(async () => { await post(`/customers/${c.id}/links`, { type: moving.type, key: moving.key }); router.push(`/customers/${c.id}`); }, 'Record moved'); }} />}
    </div>
  );
}
