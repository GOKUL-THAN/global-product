'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, FormModal, inr, inputCls, Modal, useList, ErrorNote, card } from '@/components/ui';
import { useMe } from '@/lib/me';
import { formatDay, todayISO } from '@/lib/format';

export default function Journal() {
  const canAdmin = useMe().permissions.includes('books.admin');
  const [page, setPage] = useState(1); const [creating, setCreating] = useState(false); const [opening, setOpening] = useState(false); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api(`/books/journal?page=${page}&pageSize=10`), [page]);
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Journal</h1>{canAdmin && <div className="flex flex-wrap gap-2"><button className={btn2} onClick={() => setOpening(true)}>Opening balances</button><button className={btn} onClick={() => setCreating(true)}>Manual entry</button></div>}</div>
      {opening && <FormModal title="Opening balances (CSV: code,debit,credit)" onClose={() => setOpening(false)} onSubmit={async (v) => { await post('/books/journal/opening-balances', v); reload(); }}
        fields={[{ name: 'date', label: 'As at', type: 'date', required: true }, { name: 'csv', label: 'Paste the rows, with the header line', type: 'textarea', required: true }]} />}
      <ErrorNote>{error || msg}</ErrorNote>
      {data?.items.map((e: any) => <article key={e.id} className={`p-3 text-sm ${card}`}>
        <div className="flex flex-wrap justify-between gap-2 font-medium"><span>{e.number} · {formatDay(e.date)} · {e.memo}</span><span className="text-xs text-faint">{e.source}{e.source === 'MANUAL' && canAdmin && <button className="ml-3 text-accent-text" onClick={async () => { try { await post(`/books/journal/${e.id}/reverse`); reload(); } catch (x) { setMsg(errMsg(x)); } }}>Reverse</button>}</span></div>
        <div className="overflow-x-auto"><table className="mt-1 w-full text-xs"><tbody>{e.lines.map((l: any) => <tr key={l.id}><td>{l.account.code} {l.account.name}</td><td className="text-right">{l.debitPaise ? inr(l.debitPaise) : ''}</td><td className="text-right">{l.creditPaise ? inr(l.creditPaise) : ''}</td></tr>)}</tbody></table></div></article>)}
      {data && data.total > 10 && <div className="flex gap-2"><button className={btn2} disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button><button className={btn2} disabled={page * 10 >= data.total} onClick={() => setPage(page + 1)}>Next</button></div>}
      {creating && <Manual onClose={() => setCreating(false)} onDone={reload} />}
    </div>
  );
}

function Manual({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const accounts = useList(() => api('/books/accounts'), []);
  const [rows, setRows] = useState([{ accountId: '', debit: '', credit: '' }, { accountId: '', debit: '', credit: '' }]);
  const [date, setDate] = useState(todayISO()); const [memo, setMemo] = useState(''); const [err, setErr] = useState('');
  const p = (v: string) => Math.round(Number(v || 0) * 100);
  const d = rows.reduce((s, r) => s + p(r.debit), 0), c = rows.reduce((s, r) => s + p(r.credit), 0);
  const upd = (i: number, k: string, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <Modal title="Manual journal entry" onClose={onClose}>
      <div className="space-y-2 text-sm"><input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /><input aria-label="Memo" placeholder="Memo" value={memo} onChange={(e) => setMemo(e.target.value)} className={inputCls} />
        {rows.map((r, i) => <div key={i} className="grid grid-cols-2 gap-1 sm:flex"><select aria-label={`Account ${i + 1}`} value={r.accountId} onChange={(e) => upd(i, 'accountId', e.target.value)} className={inputCls + ' col-span-2 min-w-0'}><option value="">Account…</option>{(accounts.data ?? []).filter((a: any) => a.isActive).map((a: any) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>
          <input aria-label={`Debit ${i + 1}`} type="number" step="0.01" min="0" placeholder="Debit" value={r.debit} onChange={(e) => upd(i, 'debit', e.target.value)} className={inputCls + ' w-24'} /><input aria-label={`Credit ${i + 1}`} type="number" step="0.01" min="0" placeholder="Credit" value={r.credit} onChange={(e) => upd(i, 'credit', e.target.value)} className={inputCls + ' w-24'} /></div>)}
        <button type="button" className={btn2} onClick={() => setRows([...rows, { accountId: '', debit: '', credit: '' }])}>+ Line</button>
        <p className={d === c && d > 0 ? 'text-success' : 'text-warn'}>Debit {inr(d)} · Credit {inr(c)} {d === c && d > 0 ? '✓ balanced' : '— must balance'}</p>
        <ErrorNote>{err}</ErrorNote></div>
      <div className="mt-3 flex justify-end gap-2"><button className={btn2} onClick={onClose}>Cancel</button>
        <button className={btn} disabled={d !== c || d === 0 || !memo} onClick={async () => { try { await post('/books/journal', { date, memo, lines: rows.filter((r) => r.accountId).map((r) => ({ accountId: r.accountId, debitPaise: p(r.debit) || undefined, creditPaise: p(r.credit) || undefined })) }); onDone(); onClose(); } catch (e) { setErr(errMsg(e)); } }}>Post</button></div>
    </Modal>
  );
}
