'use client';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, Field, FormModal, inr, useList } from '@/components/ui';
import { customInitial, ENTITY_OF, splitCustom, useCustomFields, type Entity } from '@/lib/crm-meta';
import { useMe } from '@/lib/me';
import { SupportHistory } from '@/components/support-history';

const STAGES = ['PROSPECTING', 'QUALIFICATION', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'];
const SPEC: Record<Entity, { title: (r: any) => string; show: [string, (r: any) => React.ReactNode][]; form: Field[] }> = {
  lead: { title: (r) => `${r.firstName} ${r.lastName}`, show: [['Company', (r) => r.company], ['Email', (r) => r.email], ['Phone', (r) => r.phone], ['Source', (r) => r.source], ['Status', (r) => r.status], ['Score', (r) => r.score]],
    form: [{ name: 'firstName', label: 'First name', required: true }, { name: 'lastName', label: 'Last name', required: true }, { name: 'company', label: 'Company' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' }, { name: 'source', label: 'Source' },
      { name: 'status', label: 'Status', type: 'select', required: true, options: ['NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED'].map((s) => ({ value: s, label: s })) }] },
  contact: { title: (r) => `${r.firstName} ${r.lastName}`, show: [['Email', (r) => r.email], ['Phone', (r) => r.phone], ['Title', (r) => r.title], ['Marketing email', (r) => (r.marketingOptOut ? 'Opted out' : 'Allowed')], ['Account', (r) => r.accountId && <Link className="text-indigo-600" href={`/crm/accounts/${r.accountId}`}>open account</Link>]],
    form: [{ name: 'firstName', label: 'First name', required: true }, { name: 'lastName', label: 'Last name', required: true }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' }, { name: 'title', label: 'Job title' }, { name: 'marketingOptOut', label: 'Marketing email', type: 'select', required: true, options: [{ value: 'false', label: 'Allowed' }, { value: 'true', label: 'Opted out' }] }] },
  account: { title: (r) => r.name, show: [['Industry', (r) => r.industry], ['Website', (r) => r.website], ['Phone', (r) => r.phone], ['City', (r) => r.city], ['State', (r) => r.state], ['GSTIN', (r) => r.gstin]],
    form: [{ name: 'name', label: 'Account name', required: true }, { name: 'industry', label: 'Industry' }, { name: 'website', label: 'Website' }, { name: 'phone', label: 'Phone' }, { name: 'city', label: 'City' }, { name: 'state', label: 'State' }, { name: 'gstin', label: 'GSTIN (15 chars)' }] },
  deal: { title: (r) => r.name, show: [['Amount', (r) => inr(r.amountPaise)], ['Stage', (r) => r.stage], ['Probability', (r) => `${r.probability}%`], ['Expected close', (r) => r.expectedClose && new Date(r.expectedClose).toLocaleDateString()], ['Lost reason', (r) => r.lostReason], ['Competitor', (r) => r.competitor]],
    form: [{ name: 'name', label: 'Deal name', required: true }, { name: 'amount', label: 'Amount (₹)', type: 'number' }, { name: 'expectedClose', label: 'Expected close', type: 'date' }, { name: 'competitor', label: 'Competitor' }] },
};

export default function Detail() {
  const { entity: seg, id } = useParams<{ entity: string; id: string }>(); const r = useRouter();
  const entity = ENTITY_OF[seg]; const me = useMe(); const canWrite = me.permissions.includes('crm.write');
  const { data, error, reload } = useList(() => api(`/crm/${seg}/${id}`), [seg, id]);
  const cf = useCustomFields(entity ?? 'lead');
  const pipelines = useList<any>(() => (entity === 'deal' ? api('/crm/pipelines') : Promise.resolve(null)), [entity]);
  const [editing, setEditing] = useState(false); const [adding, setAdding] = useState(false); const [msg, setMsg] = useState('');
  const related = useList(() => (entity === 'account' ? Promise.all([api(`/crm/contacts?accountId=${id}&pageSize=50`), api(`/crm/deals?accountId=${id}&pageSize=50`)]) : Promise.resolve(null)), [id]);
  if (!entity) return <p role="alert" className="text-red-600">Unknown record type</p>;
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading…</p>;
  const spec = SPEC[entity]; const locked = data.status === 'CONVERTED' || ['WON', 'LOST'].includes(data.stage);
  const act = async (fn: () => Promise<unknown>, after?: () => void) => { setMsg(''); try { await fn(); after ? after() : reload(); } catch (e) { setMsg(errMsg(e)); } };
  const initial: Record<string, string> = { ...Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === 'string' || typeof v === 'number').map(([k, v]) => [k, String(v)])), ...customInitial(data.custom) };
  if (entity === 'contact') initial.marketingOptOut = String(!!data.marketingOptOut);
  if (entity === 'deal') { initial.amount = String(data.amountPaise / 100); if (data.expectedClose) initial.expectedClose = String(data.expectedClose).slice(0, 10); }
  return (
    <div className="space-y-6">
      <Link href={`/crm/${seg}`} className="text-sm text-indigo-600">← {seg}</Link>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{spec.title(data)}</h1>
        {canWrite && <div className="flex gap-2">
          {entity === 'lead' && data.status !== 'CONVERTED' && <button className={btn} onClick={() => act(async () => { const c = await post(`/crm/leads/${id}/convert`, {}); r.push(`/crm/deals/${c.dealId}`); }, () => {})}>Convert</button>}
          {entity === 'deal' && <select aria-label="Stage" value={data.stage} className="rounded-md border px-2 text-sm" onChange={(e) => { let lostReason: string | undefined; if (e.target.value === 'LOST') { lostReason = prompt('Reason for losing this deal?') ?? ''; if (!lostReason) return; } act(() => post(`/crm/deals/${id}/stage`, { stage: e.target.value, lostReason })); }}>{(pipelines.data?.find((p: any) => p.id === (data.pipelineId ?? null))?.stages ?? STAGES.map((key) => ({ key, name: key }))).map((s: any) => <option key={s.key} value={s.key}>{data.pipelineId ? s.name : s.key}</option>)}</select>}
          {!locked && <button className={btn2} onClick={() => setEditing(true)}>Edit</button>}
          <button className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50" onClick={() => confirm('Delete this record?') && act(() => api(`/crm/${seg}/${id}`, { method: 'DELETE' }), () => r.push(`/crm/${seg}`))}>Delete</button></div>}</div>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      {locked && <p className="rounded bg-slate-100 p-2 text-sm text-slate-600">This record is closed and read-only.</p>}
      <dl className="grid gap-x-8 gap-y-3 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200 md:grid-cols-3">
        {spec.show.map(([k, f]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd>{f(data) || '—'}</dd></div>)}
        {cf.defs.map((d) => <div key={d.id}><dt className="text-xs text-slate-500">{d.label}</dt><dd>{[data.custom?.[d.key] ?? '—'].flat().map((x) => (x === true ? 'Yes' : x === false ? 'No' : String(x))).join(', ')}</dd></div>)}</dl>
      {entity === 'account' && related.data && <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-2 font-medium">Contacts ({related.data[0].total})</h2>{related.data[0].items.map((c: any) => <Link key={c.id} href={`/crm/contacts/${c.id}`} className="block py-1 text-sm text-indigo-600">{c.firstName} {c.lastName}</Link>)}</section>
        <section className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-2 font-medium">Deals ({related.data[1].total})</h2>{related.data[1].items.map((d: any) => <Link key={d.id} href={`/crm/deals/${d.id}`} className="block py-1 text-sm text-indigo-600">{d.name} · {inr(d.amountPaise)}</Link>)}</section></div>}
      {(entity === 'contact' || entity === 'account') && me.permissions.includes('desk.read') && me.products.some((p) => p.key === 'desk') && <SupportHistory query={`${entity}Id=${id}`} />}
      <section><div className="mb-2 flex items-center justify-between"><h2 className="font-medium">Activity timeline</h2>{canWrite && <button className={btn2} onClick={() => setAdding(true)}>Add activity</button>}</div>
        <ul className="rounded-lg bg-white ring-1 ring-slate-200">{data.activities.length === 0 && <li className="p-4 text-sm text-slate-500">No activity yet</li>}
          {data.activities.map((a: any) => <li key={a.id} className="flex items-start justify-between border-b p-3 text-sm last:border-0"><div><span className="mr-2 rounded bg-slate-100 px-1.5 text-xs">{a.type}</span>{a.subject}{a.notes && <p className="text-slate-500">{a.notes}</p>}
            <p className="text-xs text-slate-400">{a.dueAt ? `Due ${new Date(a.dueAt).toLocaleString()} · ` : ''}{a.completedAt ? 'Done' : 'Open'}</p></div>
            {canWrite && !a.completedAt && <button className="text-indigo-600" onClick={() => act(() => post(`/crm/activities/${a.id}/complete`))}>Mark done</button>}</li>)}</ul></section>
      {editing && <FormModal title={`Edit ${entity}`} initial={initial} fields={[...spec.form, ...cf.fields]} onClose={() => setEditing(false)}
        onSubmit={async (v) => { const body: any = splitCustom(v, cf.defs); if (entity === 'deal') { if (body.amount !== undefined) body.amountPaise = Math.round(Number(body.amount) * 100); delete body.amount; } if (body.marketingOptOut !== undefined) body.marketingOptOut = body.marketingOptOut === 'true'; await api(`/crm/${seg}/${id}`, { method: 'PATCH', body: JSON.stringify(body) }); reload(); }} />}
      {adding && <FormModal title="Add activity" onClose={() => setAdding(false)} onSubmit={async (v) => { await post('/crm/activities', { ...v, dueAt: v.dueAt ? new Date(v.dueAt).toISOString() : undefined, entity, entityId: id }); reload(); }}
        fields={[{ name: 'type', label: 'Type', type: 'select', required: true, options: ['TASK', 'CALL', 'MEETING', 'NOTE'].map((t) => ({ value: t, label: t })) }, { name: 'subject', label: 'Subject', required: true }, { name: 'dueAt', label: 'Due', type: 'date' }, { name: 'notes', label: 'Notes', type: 'textarea' }]} />}
    </div>
  );
}
