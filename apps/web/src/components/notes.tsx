'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, inr, useList, Badge, ErrorNote } from '@/components/ui';
import { useMe } from '@/lib/me';
import { todayISO, formatDay } from '@/lib/format';

/** Credit notes (against invoices) or debit notes (against bills). */
export function NotesPage({ credit }: { credit: boolean }) {
  const canWrite = useMe().permissions.includes('books.write'); const path = credit ? 'credit-notes' : 'debit-notes'; const docPath = credit ? 'invoices' : 'bills';
  const [page, setPage] = useState(1); const [creating, setCreating] = useState(false); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api(`/books/${path}?page=${page}&pageSize=15`), [path, page]);
  const docs = useList(() => (creating ? api(`/books/${docPath}?pageSize=100`) : Promise.resolve(null)), [creating, docPath]);
  const open = (docs.data?.items ?? []).filter((d: any) => ['SENT', 'OPEN', 'PARTIAL'].includes(d.status));
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{credit ? 'Credit notes' : 'Debit notes'}</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>{credit ? 'New credit note' : 'New debit note'}</button>}</div>
      <p className="text-sm text-muted">{credit ? 'Reduce what a customer owes on an open invoice (returns, discounts, corrections).' : 'Reduce what you owe a vendor on an open bill (returned goods, price corrections).'} Notes are issued immediately and can be voided.</p>
      <ErrorNote>{err || error}</ErrorNote>{msg && <p role="status" className="text-sm text-success">{msg}</p>}
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage} empty="No notes yet"
        columns={[{ header: 'Number', cell: (n: any) => n.number }, { header: credit ? 'Customer' : 'Vendor', cell: (n: any) => n.party }, { header: credit ? 'Invoice' : 'Bill', cell: (n: any) => n.against }, { header: 'Date', cell: (n: any) => formatDay(n.date) }, { header: 'Reason', cell: (n: any) => n.reason }, { header: 'Total', cell: (n: any) => inr(n.totalPaise) }, { header: 'Status', cell: (n: any) => <Badge tone={n.status === 'ISSUED' ? 'success' : 'neutral'}>{n.status}</Badge> },
          { header: '', cell: (n: any) => canWrite && n.status === 'ISSUED' && <button className="text-danger" onClick={async () => { if (!confirm('Void this note? A reversing journal entry will be posted.')) return; setErr(''); setMsg(''); try { await post(`/books/${path}/${n.id}/void`); setMsg(`${n.number} voided`); reload(); } catch (e) { setErr(errMsg(e)); } }}>Void</button> }]} />
      {creating && <FormModal title={credit ? 'New credit note' : 'New debit note'} onClose={() => setCreating(false)} submitLabel="Issue note" initial={{ gstRate: '18', quantity: '1', date: todayISO() }}
        onSubmit={async (v) => { await post(`/books/${path}`, { documentId: v.documentId, date: v.date, reason: v.reason, keepExcessAsCredit: credit ? v.keep === 'yes' : undefined, lines: [{ description: v.description, quantity: Number(v.quantity), ratePaise: Math.round(Number(v.rate) * 100), gstRate: Number(v.gstRate) }] }); setMsg('Note issued'); reload(); }}
        fields={[{ name: 'documentId', label: credit ? 'Invoice' : 'Bill', type: 'select', required: true, options: open.map((d: any) => ({ value: d.id, label: `${d.number} – ${credit ? d.customer?.name : d.vendor?.name} (${inr(d.totalPaise - d.paidPaise - d.creditedPaise)} due)` })) }, { name: 'date', label: 'Date', type: 'date', required: true }, { name: 'reason', label: 'Reason', required: true },
          { name: 'description', label: 'Line description', required: true }, { name: 'quantity', label: 'Quantity', type: 'number', required: true }, { name: 'rate', label: 'Rate (₹, before GST)', type: 'number', required: true }, { name: 'gstRate', label: 'GST %', type: 'select', required: true, options: ['0', '5', '12', '18', '28'].map((x) => ({ value: x, label: `${x}%` })) }, ...(credit ? [{ name: 'keep', label: 'If it is more than is due', type: 'select' as const, options: [{ value: 'no', label: 'Do not allow' }, { value: 'yes', label: 'Keep the excess as customer credit' }] }] : [])]} />}
    </div>
  );
}
