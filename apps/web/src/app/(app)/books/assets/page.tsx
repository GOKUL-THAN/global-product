'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inr, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Assets() {
  const admin = useMe().permissions.includes('books.admin');
  const list = useList(() => api('/books/assets'), []); const accounts = useList(() => api('/books/accounts'), []);
  const [adding, setAdding] = useState(false); const [disposing, setDisposing] = useState<any>(null);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7)); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const cash = (accounts.data ?? []).filter((a: any) => a.type === 'ASSET' && a.isActive && (!a.systemKey || a.systemKey === 'BANK' || a.systemKey === 'CASH')).map((a: any) => ({ value: a.id, label: `${a.code} ${a.name}` }));
  const depreciate = async () => { setErr(''); setMsg(''); try { const r = await post('/books/assets/depreciate', { month }); setMsg(r.assets ? `Depreciated ${r.assets} asset(s), ${inr(r.totalPaise)}` : 'Nothing left to depreciate for that month'); list.reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Fixed assets</h1>{admin && <button className={btn} onClick={() => setAdding(true)}>Add asset</button>}</div>
      {admin && <div className="flex items-end gap-2"><label className="text-sm">Depreciation month<input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={inputCls} /></label><button className={btn2} onClick={depreciate}>Run depreciation</button></div>}
      {msg && <p role="status" className="text-sm text-green-700">{msg}</p>}{err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <DataTable rows={list.data} error={list.error} loading empty="No assets yet" columns={[
        { header: 'Code', cell: (a: any) => a.code }, { header: 'Name', cell: (a: any) => a.name }, { header: 'Cost', cell: (a: any) => inr(a.costPaise) }, { header: 'Depreciated', cell: (a: any) => inr(a.accumulatedPaise) },
        { header: 'Book value', cell: (a: any) => inr(a.costPaise - a.accumulatedPaise) }, { header: 'Method', cell: (a: any) => (a.method === 'STRAIGHT_LINE' ? `Straight line, ${a.usefulLifeMonths} months` : `Written down, ${a.annualRatePct}% a year`) },
        { header: 'Status', cell: (a: any) => a.status }, { header: '', cell: (a: any) => admin && a.status === 'ACTIVE' && <button className="text-red-600" onClick={() => setDisposing(a)}>Dispose</button> }]} />
      {adding && <FormModal title="Add asset" onClose={() => setAdding(false)} initial={{ method: 'STRAIGHT_LINE', life: '36', salvage: '0', acquiredOn: new Date().toISOString().slice(0, 10) }}
        onSubmit={async (v) => { await post('/books/assets', { name: v.name, costPaise: Math.round(Number(v.cost) * 100), salvagePaise: Math.round(Number(v.salvage ?? 0) * 100), method: v.method, usefulLifeMonths: Number(v.life), annualRatePct: v.rate ? Number(v.rate) : undefined, acquiredOn: v.acquiredOn, paidFromId: v.paidFromId }); list.reload(); }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'cost', label: 'Cost (₹)', type: 'number', required: true }, { name: 'salvage', label: 'Salvage value (₹)', type: 'number' }, { name: 'acquiredOn', label: 'Acquired on', type: 'date', required: true },
          { name: 'method', label: 'Method', type: 'select', required: true, options: [{ value: 'STRAIGHT_LINE', label: 'Straight line' }, { value: 'WRITTEN_DOWN', label: 'Written-down value' }] }, { name: 'life', label: 'Useful life (months)', type: 'number', required: true },
          { name: 'rate', label: 'Annual rate % (written-down only)', type: 'number' }, { name: 'paidFromId', label: 'Paid from (blank if already recorded by a bill)', type: 'select', options: cash }]} />}
      {disposing && <FormModal title={`Dispose ${disposing.code}`} submitLabel="Dispose" onClose={() => setDisposing(null)} initial={{ date: new Date().toISOString().slice(0, 10), proceeds: '0' }}
        onSubmit={async (v) => { await post(`/books/assets/${disposing.id}/dispose`, { date: v.date, proceedsPaise: Math.round(Number(v.proceeds ?? 0) * 100), receivedInId: v.receivedInId }); list.reload(); }}
        fields={[{ name: 'date', label: 'Date', type: 'date', required: true }, { name: 'proceeds', label: 'Sale proceeds (₹)', type: 'number', required: true }, { name: 'receivedInId', label: 'Received in', type: 'select', options: cash }]} />}
    </div>
  );
}
