'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { downloadCsv } from '@/lib/download';
import { inr, inputCls, useList } from '@/components/ui';

const REPORTS = [['trial-balance', 'Trial balance'], ['profit-loss', 'Profit & loss'], ['balance-sheet', 'Balance sheet'], ['cash-movements', 'Cash movements'], ['general-ledger', 'General ledger'], ['receivables-aging', 'Receivables aging'], ['payables-aging', 'Payables aging'], ['grni', 'Goods received not billed'], ['gst-summary', 'GST summary']] as const;
const Row = ({ a, b, bold }: { a: React.ReactNode; b: React.ReactNode; bold?: boolean }) => <tr className={bold ? 'border-t font-semibold' : ''}><td className="py-1">{a}</td><td className="py-1 text-right">{b}</td></tr>;

export default function Reports() {
  const [rep, setRep] = useState<string>('trial-balance'); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [acct, setAcct] = useState('');
  const accounts = useList(() => api('/books/accounts'), []);
  const qs = new URLSearchParams({ ...(from && { from }), ...(to && { to }), ...(acct && rep === 'general-ledger' && { accountId: acct }) }).toString();
  const { data: res, error } = useList(() => (rep === 'general-ledger' && !acct ? Promise.resolve(null) : api(`/books/reports/${rep}?${qs}`).then((data) => ({ rep, data }))), [rep, from, to, acct]);
  const d = res && res.rep === rep ? res.data : null; // never render one report's data with another's layout
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Financial reports</h1>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Report" value={rep} onChange={(e) => setRep(e.target.value)} className={inputCls + ' max-w-[12rem]'}>{REPORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        {!['receivables-aging', 'payables-aging', 'grni'].includes(rep) && <><input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + ' max-w-[10rem]'} /><input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + ' max-w-[10rem]'} /></>}
        {rep === 'general-ledger' && <select aria-label="Account" value={acct} onChange={(e) => setAcct(e.target.value)} className={inputCls + ' max-w-[14rem]'}><option value="">Choose account…</option>{(accounts.data ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>}</div>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {d && <div className="max-w-3xl rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200"><table className="w-full"><tbody>
        {rep === 'trial-balance' && <><tr className="text-left text-slate-500"><th>Account</th><th className="text-right">Debit</th><th className="text-right">Credit</th></tr>
          {d.rows.map((r: any) => <tr key={r.code}><td className="py-1">{r.code} {r.name}</td><td className="text-right">{r.debitPaise ? inr(r.debitPaise) : ''}</td><td className="text-right">{r.creditPaise ? inr(r.creditPaise) : ''}</td></tr>)}
          <tr className="border-t font-semibold"><td>Total {d.balanced ? '✓' : '✗ UNBALANCED'}</td><td className="text-right">{inr(d.totalDebitPaise)}</td><td className="text-right">{inr(d.totalCreditPaise)}</td></tr></>}
        {rep === 'profit-loss' && <><tr><td colSpan={2} className="font-medium">Income</td></tr>{d.income.map((r: any) => <Row key={r.code} a={r.name} b={inr(r.amountPaise)} />)}<Row bold a="Total income" b={inr(d.totalIncomePaise)} />
          <tr><td colSpan={2} className="pt-3 font-medium">Expenses</td></tr>{d.expenses.map((r: any) => <Row key={r.code} a={r.name} b={inr(r.amountPaise)} />)}<Row bold a="Total expenses" b={inr(d.totalExpensesPaise)} /><Row bold a="Net profit" b={inr(d.netProfitPaise)} /></>}
        {rep === 'balance-sheet' && <>{(['assets', 'liabilities', 'equity'] as const).flatMap((g) => [<tr key={g}><td colSpan={2} className="pt-2 font-medium capitalize">{g}</td></tr>, ...d[g].map((r: any) => <Row key={g + r.code} a={r.name} b={inr(r.amountPaise)} />)])}
          <Row a="Current earnings" b={inr(d.currentEarningsPaise)} /><Row bold a="Total assets" b={inr(d.totalAssetsPaise)} /><Row bold a={`Liabilities + equity ${d.balanced ? '✓' : '✗'}`} b={inr(d.totalLiabilitiesPaise + d.totalEquityPaise)} /></>}
        {rep === 'general-ledger' && <><tr className="text-left text-slate-500"><th>Date / entry</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr><tr><td>Opening</td><td /><td /><td className="text-right">{inr(d.openingPaise)}</td></tr>
          {d.rows.map((r: any, i: number) => <tr key={i}><td className="py-1">{r.date.slice(0, 10)} {r.number} {r.memo}</td><td className="text-right">{r.debitPaise ? inr(r.debitPaise) : ''}</td><td className="text-right">{r.creditPaise ? inr(r.creditPaise) : ''}</td><td className="text-right">{inr(r.balancePaise)}</td></tr>)}
          <tr className="border-t font-semibold"><td>Closing</td><td /><td /><td className="text-right">{inr(d.closingPaise)}</td></tr></>}
        {rep === 'receivables-aging' && <><tr className="text-left text-slate-500"><th>Customer</th><th className="text-right">Current</th><th className="text-right">1-30</th><th className="text-right">31-60</th><th className="text-right">61-90</th><th className="text-right">90+</th><th className="text-right">Total</th></tr>
          {d.rows.map((r: any) => <tr key={r.customerId}><td className="py-1">{r.customer}</td>{['current', 'd1_30', 'd31_60', 'd61_90', 'd90plus', 'totalPaise'].map((k) => <td key={k} className="text-right">{inr(r[k])}</td>)}</tr>)}
          <tr className="border-t font-semibold"><td>Total</td>{['current', 'd1_30', 'd31_60', 'd61_90', 'd90plus', 'totalPaise'].map((k) => <td key={k} className="text-right">{inr(d.totals[k])}</td>)}</tr></>}
        {rep === 'payables-aging' && <><tr className="text-left text-slate-500"><th>Vendor</th><th className="text-right">Current</th><th className="text-right">1-30</th><th className="text-right">31-60</th><th className="text-right">61-90</th><th className="text-right">90+</th><th className="text-right">Total</th></tr>
          {d.rows.map((r: any) => <tr key={r.vendorId}><td className="py-1">{r.vendor}</td>{['current', 'd1_30', 'd31_60', 'd61_90', 'd90plus', 'totalPaise'].map((k) => <td key={k} className="text-right">{inr(r[k])}</td>)}</tr>)}
          <tr className="border-t font-semibold"><td>Total</td>{['current', 'd1_30', 'd31_60', 'd61_90', 'd90plus', 'totalPaise'].map((k) => <td key={k} className="text-right">{inr(d.totals[k])}</td>)}</tr></>}
        {rep === 'grni' && <><tr className="text-left text-slate-500"><th>Purchase order</th><th>Supplier</th><th className="text-right">Unbilled value</th></tr>{d.rows.map((r: any) => <tr key={r.purchaseOrderId}><td className="py-1">{r.number}</td><td>{r.supplier}</td><td className="text-right">{inr(r.unbilledValuePaise)}</td></tr>)}
          <tr className="border-t font-semibold"><td colSpan={2}>Unbilled on purchase orders</td><td className="text-right">{inr(d.purchaseOrderUnbilledPaise)}</td></tr><tr><td colSpan={2}>GRNI account balance</td><td className="text-right">{inr(d.glBalancePaise)}</td></tr><tr><td colSpan={2} title={d.note}>Other (no PO / manual)</td><td className="text-right">{inr(d.otherPaise)}</td></tr></>}
        {rep === 'gst-summary' && <><tr><td colSpan={4} className="pb-2"><button type="button" className="text-indigo-600" onClick={() => downloadCsv(`/books/reports/gstr1.csv?${qs}`, 'gstr1-outward-supplies.csv')}>Download invoice list for GSTR-1 (CSV)</button></td></tr><tr className="text-left text-slate-500"><th /><th className="text-right">CGST</th><th className="text-right">SGST</th><th className="text-right">IGST</th></tr>
          <tr><td>Output tax (sales)</td><td className="text-right">{inr(d.outputPaise.cgst)}</td><td className="text-right">{inr(d.outputPaise.sgst)}</td><td className="text-right">{inr(d.outputPaise.igst)}</td></tr>
          <tr><td>Input tax credit (purchases)</td><td className="text-right">{inr(d.inputPaise.cgst)}</td><td className="text-right">{inr(d.inputPaise.sgst)}</td><td className="text-right">{inr(d.inputPaise.igst)}</td></tr>
          <tr className="border-t font-semibold"><td>Net GST payable</td><td colSpan={3} className="text-right">{inr(d.netPayablePaise)}</td></tr></>}
        {rep === 'cash-movements' && <><Row a="Opening cash & bank" b={inr(d.openingPaise)} /><Row a="Cash inflows" b={inr(d.inflowsPaise)} /><Row a="Cash outflows" b={inr(d.outflowsPaise)} />
          <Row bold a="Net cash flow" b={inr(d.netCashFlowPaise)} /><Row bold a="Closing cash & bank" b={inr(d.closingPaise)} />
          {d.items.length > 0 && <><tr><td colSpan={2} className="pt-4 font-medium">Cash movements</td></tr>{d.items.map((x: any, i: number) => <Row key={i} a={`${x.date.slice(0, 10)} · ${x.number} · ${x.memo}`} b={x.inflowPaise ? `+${inr(x.inflowPaise)}` : `-${inr(x.outflowPaise)}`} />)}</>}</>}
      </tbody></table></div>}
    </div>
  );
}
