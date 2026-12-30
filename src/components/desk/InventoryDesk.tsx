'use client';

import { useState } from 'react';
import { formatDate } from '@/lib/dates';
import { ITEM_KINDS, type Item, type Loan } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

interface Data { manage: boolean; loans: Loan[]; items: (Item & { out: number })[]; people: { id: string; name: string }[]; today: string }

const day = (d: string) => formatDate(`${d}T12:00:00+05:30`);

export default function InventoryDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/inventory');
  const [item, setItem] = useState({ name: '', kind: ITEM_KINDS[0], total: 1 });
  const [issue, setIssue] = useState({ itemId: '', userId: '', due: '' });

  return (
    <Frame title="Books &amp; Items" subtitle={data?.manage ? 'Stock, and who has what.' : 'Books and items issued to you.'} notice={notice} loading={!data}>
      {data?.manage && (
        <>
          <form onSubmit={async (e) => { e.preventDefault(); if (await send({ action: 'ADD_ITEM', ...item }, 'Item added.')) setItem({ ...item, name: '' }); }} className="card flex flex-wrap items-end gap-2 p-4 text-sm">
            <label className="min-w-[180px] flex-1">New item<input required minLength={2} maxLength={150} value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} className="input-field mt-1 w-full" /></label>
            <label>Type<select value={item.kind} onChange={(e) => setItem({ ...item, kind: e.target.value })} className="input-field mt-1">{ITEM_KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
            <label>Copies<input type="number" min={1} max={10000} value={item.total} onChange={(e) => setItem({ ...item, total: Number(e.target.value) })} className="input-field mt-1 w-24" /></label>
            <button disabled={busy} className="btn-primary px-4 py-2 text-sm">Add</button>
          </form>

          {data.items.length > 0 && (
            <>
              <ul className="card divide-y divide-gray-100 text-sm">
                {data.items.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                    <span className="flex-1">{i.name} <span className="text-xs text-gray-500">{i.kind}</span></span>
                    <span>{i.total - i.out} of {i.total} in stock</span>
                    <button type="button" onClick={() => window.confirm(`Delete ${i.name}?`) && send({ action: 'DELETE_ITEM', id: i.id }, 'Deleted.')} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>
                  </li>
                ))}
              </ul>
              <form onSubmit={(e) => { e.preventDefault(); send({ action: 'ISSUE', ...issue }, 'Issued.'); }} className="card flex flex-wrap items-end gap-2 p-4 text-sm">
                <label>Item<select required value={issue.itemId} onChange={(e) => setIssue({ ...issue, itemId: e.target.value })} className="input-field mt-1"><option value="">Choose</option>{data.items.map((i) => <option key={i.id} value={i.id} disabled={i.out >= i.total}>{i.name}</option>)}</select></label>
                <label>To<select required value={issue.userId} onChange={(e) => setIssue({ ...issue, userId: e.target.value })} className="input-field mt-1"><option value="">Choose</option>{data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                <label>Return by<input type="date" required min={data.today} value={issue.due} onChange={(e) => setIssue({ ...issue, due: e.target.value })} className="input-field mt-1" /></label>
                <button disabled={busy} className="btn-primary px-4 py-2 text-sm">Issue</button>
              </form>
            </>
          )}
        </>
      )}

      {!data?.loans.length ? <Empty>Nothing issued.</Empty> : (
        <ul className="card divide-y divide-gray-100 text-sm">
          {data.loans.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
              <span className="flex-1"><b>{l.itemName}</b>{data.manage && ` · ${l.userName}`}<span className="block text-xs text-gray-500">Issued {day(l.issued)}</span></span>
              <span className={!l.returned && l.due < data.today ? 'font-bold text-red-600' : 'text-gray-600'}>{l.returned ? `Returned ${day(l.returned)}` : `Due ${day(l.due)}`}</span>
              {data.manage && !l.returned && <button type="button" onClick={() => send({ action: 'RETURN', id: l.id }, 'Marked as returned.')} className="text-xs font-semibold text-brand-700 hover:underline">Mark returned</button>}
            </li>
          ))}
        </ul>
      )}
    </Frame>
  );
}
