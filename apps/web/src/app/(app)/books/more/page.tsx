'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, inr, inputCls, useList, type Field } from '@/components/ui';
import { paise, Section, today, useRun, WhenReady } from '@/components/feature';
import { useMe } from '@/lib/me';

type Form = { title: string; fields: Field[]; submit: (v: Record<string, string>) => Promise<unknown>; initial?: Record<string, string> };

export default function BooksMore() {
  const me = useMe(); const canWrite = me.permissions.includes('books.write'), isAdmin = me.permissions.includes('books.admin');
  const [form, setForm] = useState<Form | null>(null);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const from = `${month}-01`, to = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const credits = useList<any>(() => api('/books/credits'), []);
  const customers = useList<any>(() => api('/books/parties?kind=CUSTOMER&pageSize=100'), []);
  const invoices = useList<any>(() => api('/books/invoices?pageSize=100'), []);
  const banks = useList<any>(() => api('/books/bank/accounts'), []);
  const recs = useList<any>(() => api('/books/bank/reconciliations'), []);
  const gst = useList<any>(() => api(`/books/reports/gstr3b?from=${from}&to=${to}`), [month]);
  const group = useList<any>(() => api(`/books/reports/consolidated?from=${from}&to=${to}`), [month]);
  const [bankId, setBankId] = useState('');
  const lines = useList<any>(() => (bankId ? api(`/books/bank/lines?accountId=${bankId}&status=unmatched&pageSize=100`) : Promise.resolve(null)), [bankId]);
  const unclaimed = useList<any>(() => (bankId ? api(`/books/bank/unclaimed/${bankId}`) : Promise.resolve(null)), [bankId]);
  const reload = () => { lines.reload(); unclaimed.reload(); credits.reload(); recs.reload(); gst.reload(); invoices.reload(); };
  const { run, note } = useRun(reload);
  const custs = (customers.data?.items ?? []).map((c: any) => ({ value: c.id, label: c.name }));
  const bankOpts = (banks.data?.items ?? banks.data ?? []).map((b: any) => ({ value: b.id, label: `${b.code} ${b.name}` }));
  const open = (title: string, fields: Field[], submit: Form['submit'], initial?: Record<string, string>) => setForm({ title, fields, submit, initial });
  const money: Field = { name: 'amount', label: 'Amount (₹)', type: 'number', required: true };
  const date: Field = { name: 'date', label: 'Date', type: 'date', required: true };
  const boxes: [string, string][] = [['outwardTaxable', 'Outward taxable supplies'], ['inwardReverseCharge', 'Inward under reverse charge'], ['itcReverseCharge', 'Credit: reverse charge'], ['itcAllOther', 'Credit: all other']];

  return (
    <WhenReady lists={[customers, invoices, banks]}>
      <h1 className="text-2xl font-semibold">Advances, reconciliation & GST</h1>
      {note}
      <Section title="Customer advances and credits" action={canWrite && <button className={btn} onClick={() => open('Record an advance', [{ name: 'customerId', label: 'Customer', type: 'select', required: true, options: custs }, { name: 'accountId', label: 'Received into', type: 'select', required: true, options: bankOpts }, money, date, { name: 'reference', label: 'Reference' }], (v) => post('/books/credits', { customerId: v.customerId, accountId: v.accountId, amountPaise: paise(v.amount), date: v.date, reference: v.reference }), { date: today() })}>Record advance</button>}>
        <DataTable rows={credits.data?.items ?? null} error={credits.error} empty="No advances or credits" columns={[
          { header: 'Customer', cell: (r: any) => r.customer }, { header: 'Kind', cell: (r: any) => r.kind }, { header: 'Date', cell: (r: any) => r.date.slice(0, 10) },
          { header: 'Amount', cell: (r: any) => inr(Number(r.amountPaise)) }, { header: 'Available', cell: (r: any) => inr(Number(r.availablePaise)) },
          { header: '', key: 'a', cell: (r: any) => Number(r.availablePaise) > 0 && <span className="space-x-2">
            {canWrite && <button className={btn2} onClick={() => open('Apply to an invoice', [{ name: 'invoiceId', label: 'Invoice', type: 'select', required: true, options: (invoices.data?.items ?? []).filter((i: any) => i.customerId === r.partyId && !['DRAFT', 'VOID', 'PAID'].includes(i.status)).map((i: any) => ({ value: i.id, label: `${i.number} ${inr(Number(i.totalPaise))}` })) }, money, date], (v) => post(`/books/credits/${r.id}/apply`, { invoiceId: v.invoiceId, amountPaise: paise(v.amount), date: v.date }), { date: today() })}>Apply</button>}
            {isAdmin && <button className={btn2} onClick={() => open('Refund to customer', [{ name: 'accountId', label: 'Paid from', type: 'select', required: true, options: bankOpts }, money, date, { name: 'reference', label: 'Reference' }], (v) => post(`/books/credits/${r.id}/refund`, { accountId: v.accountId, amountPaise: paise(v.amount), date: v.date, reference: v.reference }), { date: today() })}>Refund</button>}
          </span> },
        ]} />
      </Section>

      <Section title="Signed-off bank reconciliations" action={isAdmin && <button className={btn2} onClick={() => open('Sign off a reconciliation', [{ name: 'accountId', label: 'Bank account', type: 'select', required: true, options: bankOpts }, { name: 'statementDate', label: 'Statement date', type: 'date', required: true }, { name: 'balance', label: 'Closing balance on the statement (₹)', type: 'number', required: true }, { name: 'note', label: 'Note' }], (v) => post('/books/bank/reconciliations', { accountId: v.accountId, statementDate: v.statementDate, statementBalancePaise: paise(v.balance), note: v.note }))}>Sign off</button>}>
        <DataTable rows={recs.data?.items ?? null} error={recs.error} empty="Nothing signed off yet" columns={[
          { header: 'Statement date', cell: (r: any) => r.statementDate.slice(0, 10) }, { header: 'Balance', cell: (r: any) => inr(Number(r.statementBalancePaise)) }, { header: 'Note', cell: (r: any) => r.note ?? '' },
          { header: '', key: 'a', cell: (r: any) => isAdmin && <button className={btn2} onClick={() => run(() => post(`/books/bank/reconciliations/${r.id}/reopen`), 'Reopened')}>Reopen</button> },
        ]} />
      </Section>

      <Section title="Match one statement line to several entries">
        <select aria-label="Bank account for split match" value={bankId} onChange={(e) => setBankId(e.target.value)} className={inputCls + ' max-w-xs'}><option value="">Choose a bank account…</option>{bankOpts.map((b: any) => <option key={b.value} value={b.value}>{b.label}</option>)}</select>
        {bankId && canWrite && <button className={btn2} disabled={!lines.data || !unclaimed.data} onClick={() => open('Split match', [{ name: 'line', label: 'Statement line', type: 'select', required: true, options: (lines.data?.items ?? []).map((l: any) => ({ value: l.id, label: `${l.date} ${l.description} ${inr(Number(l.amountPaise))}` })) }, { name: 'entries', label: 'Entries that add up to it', type: 'multiselect', options: (unclaimed.data?.items ?? []).map((x: any) => ({ value: x.id, label: `${x.date} ${x.memo ?? x.entryNumber} ${inr(x.amountPaise)}` })) }], (v) => post(`/books/bank/lines/${v.line}/split-match`, { journalLineIds: (v.entries ?? '').split('\n').filter(Boolean) }))}>Choose line and entries</button>}
      </Section>

      <label className="block text-sm">Period<input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className={inputCls + ' max-w-[12rem]'} /></label>
      <Section title="GSTR-3B working">
        {gst.error && <p role="alert" className="text-sm text-red-600">{gst.error}</p>}
        {gst.data && <>
          <DataTable rows={boxes.map(([k, label]) => ({ id: k, label, ...gst.data[k] }))} columns={[
            { header: 'Box', cell: (r: any) => r.label }, { header: 'Taxable', cell: (r: any) => inr(r.taxablePaise) }, { header: 'IGST', cell: (r: any) => inr(r.igstPaise) },
            { header: 'CGST', cell: (r: any) => inr(r.cgstPaise) }, { header: 'SGST', cell: (r: any) => inr(r.sgstPaise) }, { header: 'Cess', cell: (r: any) => inr(r.cessPaise) },
          ]} />
          <p className="text-sm">Nil-rated supplies {inr(gst.data.outwardNilRatedPaise)} · Estimated cash payable <b>{inr(gst.data.estimatedCashPayablePaise)}</b></p>
          <p className="text-xs text-slate-500">{gst.data.note}</p>
        </>}
      </Section>
      <Section title="All companies you can read (no inter-company eliminations)">
        <DataTable rows={group.data?.companies ?? null} error={group.error} columns={[
          { header: 'Company', cell: (r: any) => r.name }, { header: 'Income', cell: (r: any) => inr(r.incomePaise) }, { header: 'Expenses', cell: (r: any) => inr(r.expensesPaise) }, { header: 'Net profit', cell: (r: any) => inr(r.netProfitPaise) },
        ]} />
      </Section>
      {form && <FormModal title={form.title} fields={form.fields} initial={form.initial} onClose={() => setForm(null)} onSubmit={async (v) => { await form.submit(v); reload(); }} />}
    </WhenReady>
  );
}
