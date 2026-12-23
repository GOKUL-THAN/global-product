'use client';
import { splitCustom, useCustomFields } from '@/lib/crm-meta';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, FormModal, inr, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

const STAGES = ['PROSPECTING', 'QUALIFICATION', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'];
export default function Deals() {
  const canWrite = useMe().permissions.includes('crm.write');
  const { data, error, reload } = useList(() => api('/crm/deals?pageSize=100'), []);
  const accounts = useList(() => api('/crm/accounts?pageSize=100'), []);
  const cf = useCustomFields('deal'); const [creating, setCreating] = useState(false); const [msg, setMsg] = useState('');
  async function move(id: string, stage: string) {
    setMsg(''); let lostReason: string | undefined;
    if (stage === 'LOST') { lostReason = prompt('Reason for losing this deal?') ?? ''; if (!lostReason) return; }
    try { await post(`/crm/deals/${id}/stage`, { stage, lostReason }); reload(); } catch (e) { setMsg(errMsg(e)); }
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Deals pipeline</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New deal</button>}</div>
      {(error || msg) && <p role="alert" className="text-sm text-red-600">{error || msg}</p>}
      <div className="grid auto-cols-[15rem] grid-flow-col gap-3 overflow-x-auto pb-2">
        {STAGES.map((s) => { const items = (data?.items ?? []).filter((d: any) => d.stage === s);
          return <section key={s} aria-label={s} className="rounded-lg bg-slate-100 p-2">
            <h2 className="px-1 text-xs font-semibold text-slate-600">{s} · {items.length} · {inr(items.reduce((a: number, d: any) => a + d.amountPaise, 0))}</h2>
            <div className="mt-2 space-y-2">{items.map((d: any) => <article key={d.id} className="rounded-md bg-white p-2 text-sm shadow-sm">
              <Link href={`/crm/deals/${d.id}`} className="font-medium text-indigo-700">{d.name}</Link><div className="text-xs text-slate-500">{d.account?.name ?? 'No account'} · {inr(d.amountPaise)}</div>
              {canWrite && <select aria-label={`Move ${d.name}`} value={d.stage} onChange={(e) => move(d.id, e.target.value)} className="mt-1 w-full rounded border text-xs">{STAGES.map((x) => <option key={x}>{x}</option>)}</select>}
              {canWrite && d.stage !== 'WON' && d.stage !== 'LOST' && <Link href={`/crm/quotes/new?dealId=${d.id}`} className="mt-1 block text-xs text-indigo-600">New quote</Link>}
              {d.lostReason && <div className="text-xs text-red-600">Lost: {d.lostReason}</div>}</article>)}</div></section>; })}
      </div>
      {creating && <FormModal title="New deal" onClose={() => setCreating(false)}
        onSubmit={async (v) => { const { amount, ...rest } = v; await post('/crm/deals', { ...(splitCustom(rest, cf.defs) as object), amountPaise: Math.round(Number(amount ?? 0) * 100) }); reload(); }}
        fields={[{ name: 'name', label: 'Deal name', required: true }, { name: 'amount', label: 'Amount (₹)', type: 'number' }, { name: 'stage', label: 'Stage', type: 'select', required: true, options: STAGES.slice(0, 4).map((s) => ({ value: s, label: s })) },
          { name: 'expectedClose', label: 'Expected close', type: 'date' }, { name: 'accountId', label: 'Account', type: 'select', options: (accounts.data?.items ?? []).map((a: any) => ({ value: a.id, label: a.name })) }, ...cf.fields]} />}
    </div>
  );
}
