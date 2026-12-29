'use client';
import { useState } from 'react';
import { api, post, ApiError } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inputCls, Kpi, Modal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

const rs = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);

/** CSV: date,description,reference,amount — amount in rupees, negative = money out. Returns lines or a precise error. */
function parseStatement(text: string): { lines?: any[]; error?: string } {
  const rows = text.split('\n').map((r) => r.trim()).filter(Boolean); const out: any[] = [];
  for (let i = 0; i < rows.length; i++) {
    const c = rows[i].split(',').map((x) => x.trim()); if (i === 0 && /^date$/i.test(c[0])) continue;
    if (c.length < 3) return { error: `Line ${i + 1}: expected date,description,reference,amount` };
    const amt = Number(c[c.length - 1]); const date = c[0];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: `Line ${i + 1}: date must be YYYY-MM-DD` };
    if (!Number.isFinite(amt) || amt === 0) return { error: `Line ${i + 1}: amount must be a non-zero number` };
    out.push({ date, description: c[1], reference: c.length > 3 && c[2] ? c[2] : undefined, amountPaise: Math.round(amt * 100) });
  }
  return out.length ? { lines: out } : { error: 'Paste at least one statement line' };
}

export default function Reconciliation() {
  const me = useMe(); const can = (p: string) => me.permissions.includes(p);
  const { data: accts } = useList<any[]>(() => api('/books/bank/accounts'), []);
  const [acct, setAcct] = useState(''); const account = acct || accts?.[0]?.id || '';
  const [filter, setFilter] = useState('unmatched'); const [page, setPage] = useState(1);
  const sum = useList<any>(() => (account ? api(`/books/bank/summary?accountId=${account}`) : Promise.resolve(null)), [account]);
  const list = useList<any>(() => (account ? api(`/books/bank/lines?accountId=${account}&status=${filter}&page=${page}&pageSize=15`) : Promise.resolve(null)), [account, filter, page]);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [imp, setImp] = useState(false); const [cand, setCand] = useState<any>(null); const [entry, setEntry] = useState<any>(null);
  const { data: allAccts } = useList<any[]>(() => api('/books/accounts'), []);
  const reload = () => { sum.reload(); list.reload(); };
  async function run(fn: () => Promise<string | void>) { setErr(''); setMsg(''); try { const m = await fn(); if (m) setMsg(m); reload(); } catch (e) { setErr(e instanceof ApiError ? e.message : errMsg(e)); } }
  if (!accts) return <p className="text-slate-500">Loading…</p>;
  const s = sum.data;
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Bank reconciliation</h1>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">Account<select aria-label="Account" className={`${inputCls} block`} value={account} onChange={(e) => { setAcct(e.target.value); setPage(1); }}>{accts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select></label>
        {can('books.write') && <><button className={btn} onClick={() => setImp(true)}>Import statement</button><label className={btn2 + ' cursor-pointer'}>Import OFX / MT940<input type="file" accept=".ofx,.qfx,.sta,.mt940,.940,.txt" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(async () => { const content = await f.text(); const r = await post('/books/bank/import-file', { accountId: account, format: /<STMTTRN>/i.test(content) ? 'ofx' : 'mt940', content }); return `Imported ${r.added} line(s)${r.skippedDuplicates ? `; ${r.skippedDuplicates} duplicate(s) skipped` : ''}.`; }); }} /></label><button className={btn2} onClick={() => run(async () => { const r = await post('/books/bank/auto-match', { accountId: account }); return `Auto-matched ${r.matched}; ${r.remaining} left for manual review.`; })}>Auto-match</button></>}
      </div>
      {err && <p role="alert" className="text-red-600">{err}</p>}{msg && <p role="status" className="text-green-700">{msg}</p>}
      {sum.error && <p role="alert" className="text-red-600">{sum.error}</p>}
      {s && <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi label="Book balance" value={rs(s.bookBalancePaise)} /><Kpi label="Cleared by bank" value={rs(s.clearedBalancePaise)} />
        <Kpi label={`In books, not on statement (${s.unclearedLedger.count})`} value={rs(s.unclearedLedger.netPaise)} /><Kpi label={`On statement, not in books (${s.statement.unmatchedCount})`} value={rs(s.statement.unmatchedNetPaise)} />
      </section>}
      {s && <p data-testid="recon-state" className={`text-sm ${s.reconciled ? 'text-green-700' : 'text-amber-700'}`}>{s.statement.matchedCount + s.statement.unmatchedCount === 0 ? 'No statement imported yet.' : s.reconciled ? 'Every statement line is matched to the ledger.' : `${s.statement.unmatchedCount} statement line(s) still need matching.`}</p>}
      <div className="flex gap-2 text-sm">{['unmatched', 'matched'].map((f) => <button key={f} className={filter === f ? btn : btn2} onClick={() => { setFilter(f); setPage(1); }}>{f === 'unmatched' ? 'Unmatched' : 'Matched'}</button>)}</div>
      <DataTable rows={list.data?.items ?? null} error={list.error} total={list.data?.total} page={page} pageSize={15} onPage={setPage} empty={filter === 'unmatched' ? 'Nothing left to match.' : 'No matched lines yet.'}
        columns={[{ header: 'Date', cell: (l: any) => l.date }, { header: 'Description', cell: (l: any) => <span>{l.description}{l.reference && <span className="text-slate-400"> · {l.reference}</span>}</span> }, { header: 'Amount', cell: (l: any) => <span className={l.amountPaise < 0 ? 'text-red-600' : ''}>{rs(l.amountPaise)}</span> },
          { header: '', cell: (l: any) => can('books.write') && (l.matched ? <button className={btn2} onClick={() => run(async () => { await post(`/books/bank/lines/${l.id}/unmatch`); return 'Unmatched.'; })}>Unmatch {l.description}</button>
            : <span className="flex gap-2"><button className={btn2} onClick={() => setCand(l)}>Find match for {l.description}</button><button className={btn2} onClick={() => setEntry(l)}>Post entry for {l.description}</button></span>) }]} />
      {imp && <ImportModal accountId={account} onClose={() => setImp(false)} onDone={(m) => { setImp(false); setMsg(m); reload(); }} />}
      {cand && <Candidates line={cand} onClose={() => setCand(null)} onMatch={(jl) => run(async () => { await post(`/books/bank/lines/${cand.id}/match`, { journalLineId: jl }); setCand(null); return 'Matched.'; })} />}
      {entry && <FormModal title="Post entry for statement line" submitLabel="Post & match" onClose={() => setEntry(null)} initial={{ memo: `Bank: ${entry.description}` }}
        fields={[{ name: 'counterAccountId', label: 'Other account', type: 'select', required: true, options: (allAccts ?? []).filter((a) => a.id !== account && a.isActive).map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })) }, { name: 'memo', label: 'Memo', required: true }]}
        onSubmit={async (v) => { const r = await post(`/books/bank/lines/${entry.id}/entry`, v); setEntry(null); setMsg(`Posted ${r.entryNumber} and matched.`); reload(); }} />}
    </div>
  );
}

function ImportModal({ accountId, onClose, onDone }: { accountId: string; onClose: () => void; onDone: (m: string) => void }) {
  return <FormModal title="Import bank statement" submitLabel="Import" onClose={onClose}
    fields={[{ name: 'csv', label: 'Statement lines (date,description,reference,amount)', type: 'textarea', required: true }]}
    onSubmit={async (v) => { const p = parseStatement(v.csv); if (p.error) throw new Error(p.error); const r = await post('/books/bank/import', { accountId, lines: p.lines }); onDone(`Imported ${r.added} line(s)${r.skippedDuplicates ? `; ${r.skippedDuplicates} duplicate(s) skipped` : ''}.`); }} />;
}

function Candidates({ line, onClose, onMatch }: { line: any; onClose: () => void; onMatch: (jl: string) => void }) {
  const { data, error } = useList<any[]>(() => api(`/books/bank/lines/${line.id}/candidates`), [line.id]);
  return <Modal title="Find match" onClose={onClose}>
    <p className="mb-2 text-sm text-slate-600">{line.date} · {line.description} · {rs(line.amountPaise)}</p>
    {error && <p role="alert" className="text-red-600">{error}</p>}{!data && !error && <p className="text-slate-500">Loading…</p>}
    {data && !data.length && <p className="text-sm text-slate-500">No ledger entry with exactly this amount. Use “Post entry” if the bank has charged or paid something you have not booked.</p>}
    <ul className="space-y-2">{data?.map((c) => <li key={c.journalLineId} className="flex items-center justify-between rounded border p-2 text-sm"><span>{c.entryNumber} · {c.date} · {c.memo} <span className="text-slate-400">({c.daysApart} day(s) apart)</span></span><button className={btn} onClick={() => onMatch(c.journalLineId)}>Match {c.entryNumber}</button></li>)}</ul>
  </Modal>;
}
