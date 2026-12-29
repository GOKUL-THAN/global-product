'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { Badge, btn, btn2, card, DataTable, Empty, errMsg, ErrorNote, inputCls, Loading, NoAccess, Tabs, useList } from '@/components/ui';
import { downloadCsv } from '@/lib/download';
import { useMe } from '@/lib/me';

const PRODUCTS = ['crm', 'books', 'inventory', 'desk', 'commerce'];
const LABEL: Record<string, string> = { crm: 'CRM', books: 'Books', inventory: 'Inventory', desk: 'Desk', commerce: 'Commerce' };
const REASON: Record<string, string> = { GSTIN: 'Same GSTIN', EMAIL: 'Same email', PHONE: 'Same phone', NAME: 'Same name' };
const badges = (list: string[]) => <span className="flex flex-wrap gap-1">{list.map((p) => <Badge key={p}>{LABEL[p]}</Badge>)}</span>;

function All() {
  const [q, setQ] = useState(''); const [sort, setSort] = useState('name'); const [page, setPage] = useState(1); const [err, setErr] = useState('');
  const query = `q=${encodeURIComponent(q)}&sort=${sort}`;
  const { data, error } = useList<any>(() => api(`/customers?${query}&page=${page}&pageSize=20`), [q, sort, page]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Search customers" placeholder="Search name, email, phone" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
        <select aria-label="Sort customers" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} className={inputCls + ' !w-auto'}><option value="name">Name</option><option value="createdAt">Newest first</option></select>
        <button className={btn2} onClick={async () => { setErr(''); try { await downloadCsv(`/customers/export?${query}`, 'customers.csv'); } catch (e) { setErr(errMsg(e)); } }}>Export CSV</button>
      </div>
      <ErrorNote>{err}</ErrorNote>
      <DataTable rows={data?.items ?? null} loading error={error} total={data?.total} page={page} pageSize={20} onPage={setPage} empty={q ? 'No customers match' : 'No customers yet'}
        columns={[
          { header: 'Name', cell: (r: any) => <Link className="text-accent-text" href={`/customers/${r.id}`}>{r.name || r.email || 'Unnamed'}</Link> },
          { header: 'Email', cell: (r: any) => r.email ?? '—' },
          { header: 'Phone', cell: (r: any) => r.phone ?? '—' },
          { header: 'Found in', cell: (r: any) => badges(r.products) },
        ]} />
    </div>
  );
}

function Suggestions() {
  const me = useMe(); const [page, setPage] = useState(1); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const { data, error, reload } = useList<any>(() => api(`/customers/suggestions?page=${page}&pageSize=10`), [page]);
  const writes = PRODUCTS.some((p) => me.permissions.includes(`${p}.write`));
  const run = async (fn: () => Promise<unknown>, done: string) => { setErr(''); setMsg(''); setBusy(true); try { await fn(); setMsg(done); reload(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); } };
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  const pages = Math.max(1, Math.ceil(data.total / 10));
  return (
    <div className="space-y-3">
      {msg && <p role="status" className="text-sm text-success">{msg}</p>}<ErrorNote>{err}</ErrorNote>
      {!data.items.length ? <Empty>No likely duplicates found</Empty> : <ul className="space-y-3">
        {data.items.map((s: any) => (
          <li key={`${s.a.id}${s.b.id}`} className={`${card} space-y-3 p-4 text-sm`}>
            <p className="font-medium">{s.reasons.map((r: string) => REASON[r]).join(' · ')}</p>
            <div className="grid gap-3 md:grid-cols-2">
              {([[s.a, s.b], [s.b, s.a]] as const).map(([keep, other]) => (
                <div key={keep.id} className="min-w-0 space-y-1 break-words">
                  <Link className="text-accent-text" href={`/customers/${keep.id}`}>{keep.name || keep.email || 'Unnamed'}</Link>
                  <p className="text-faint">{[keep.email, keep.phone].filter(Boolean).join(' · ') || 'No contact details'}</p>
                  {badges(keep.products)}
                  {writes && <button className={btn} disabled={busy} onClick={() => confirm(`Merge ${other.name || 'the other customer'} into ${keep.name || 'this customer'}? You can undo this later.`) && run(() => post('/customers/merge', { survivorId: keep.id, mergedId: other.id }), 'Customers merged')}>Keep this and merge</button>}
                </div>
              ))}
            </div>
            {writes && <button className={btn2} disabled={busy} onClick={() => run(() => post('/customers/suggestions/dismiss', { survivorId: s.a.id, mergedId: s.b.id }), 'Suggestion dismissed')}>Not the same customer</button>}
          </li>
        ))}
      </ul>}
      {pages > 1 && <div className="flex items-center gap-2 text-sm"><button className={btn2} disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button><span>Page {page} / {pages}</span><button className={btn2} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></div>}
    </div>
  );
}

export default function Customers() {
  const me = useMe(); const [tab, setTab] = useState<'all' | 'suggestions'>('all');
  if (!PRODUCTS.some((p) => me.permissions.includes(`${p}.read`) && me.products.some((x) => x.key === p))) return <NoAccess what="customers" />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Customer 360</h1>
      <p className="text-sm text-muted">One entry per customer across CRM, Books, Inventory, Desk and Commerce. You see only what your access allows.</p>
      <Tabs label="Customer views" value={tab} onChange={setTab} tabs={[{ key: 'all', label: 'Customers' }, { key: 'suggestions', label: 'Suggested matches' }]} />
      {tab === 'all' ? <All /> : <Suggestions />}
    </div>
  );
}
