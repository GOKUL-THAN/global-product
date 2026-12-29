'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, FormModal, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { DeskOptions } from '@/components/desk-extras';
import { DeskChannels } from '@/components/desk-channels';

export default function DeskSettings() {
  const me = useMe(); const isAdmin = me.permissions.includes('desk.admin'); const canWrite = me.permissions.includes('desk.write');
  const sla = useList(() => api('/desk/sla'), []); const canned = useList(() => (canWrite ? api('/desk/canned') : Promise.resolve([])), []);
  const [vals, setVals] = useState<Record<string, { f: string; r: string }>>({}); const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [adding, setAdding] = useState(false);
  const cur = (p: any) => vals[p.priority] ?? { f: String(p.firstResponseMinutes), r: String(p.resolutionMinutes) };
  async function save() { setErr(''); setMsg(''); try { await api('/desk/sla', { method: 'PUT', body: JSON.stringify({ policies: (sla.data ?? []).map((p: any) => ({ priority: p.priority, firstResponseMinutes: Number(cur(p).f), resolutionMinutes: Number(cur(p).r) })) }) }); setMsg('SLA policies saved. They apply to new tickets and to tickets whose priority changes.'); sla.reload(); } catch (e) { setErr(errMsg(e)); } }
  return (
    <div className="space-y-8"><h1 className="text-2xl font-semibold">Desk settings</h1>
      <section><h2 className="mb-2 font-medium">SLA targets (minutes, calendar time)</h2>
        <table className="text-sm"><thead><tr className="text-left text-slate-500"><th className="pr-4">Priority</th><th className="pr-4">First response</th><th>Resolution</th></tr></thead><tbody>{(sla.data ?? []).map((p: any) => <tr key={p.priority}><td className="pr-4 py-1">{p.priority}</td>
          <td className="pr-4"><input aria-label={`${p.priority} first response minutes`} disabled={!isAdmin} type="number" value={cur(p).f} onChange={(e) => setVals({ ...vals, [p.priority]: { ...cur(p), f: e.target.value } })} className={inputCls + ' w-28'} /></td>
          <td><input aria-label={`${p.priority} resolution minutes`} disabled={!isAdmin} type="number" value={cur(p).r} onChange={(e) => setVals({ ...vals, [p.priority]: { ...cur(p), r: e.target.value } })} className={inputCls + ' w-28'} /></td></tr>)}</tbody></table>
        {isAdmin ? <button className={btn + ' mt-2'} onClick={save}>Save SLA policies</button> : <p className="text-xs text-slate-500">Only Desk admins can change SLA targets.</p>}
        {err && <p role="alert" className="mt-2 text-sm text-red-600">{err}</p>}{msg && <p role="status" className="mt-2 text-sm text-green-700">{msg}</p>}</section>
      <DeskOptions isAdmin={isAdmin} />
      {isAdmin && <DeskChannels />}
      {canWrite && <section><div className="mb-2 flex items-center justify-between"><h2 className="font-medium">Canned replies</h2><button className={btn} onClick={() => setAdding(true)}>New canned reply</button></div>
        <ul className="space-y-1 text-sm">{(canned.data ?? []).map((c: any) => <li key={c.id} className="flex justify-between rounded bg-white p-2 ring-1 ring-slate-200"><span><b>{c.name}</b> — {c.body.slice(0, 80)}</span><button className="text-red-600" onClick={async () => { await api(`/desk/canned/${c.id}`, { method: 'DELETE' }); canned.reload(); }}>Delete</button></li>)}{!canned.data?.length && <li className="text-slate-500">None yet.</li>}</ul></section>}
      {adding && <FormModal title="New canned reply" onClose={() => setAdding(false)} onSubmit={async (v) => { await post('/desk/canned', v); canned.reload(); }} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'body', label: 'Text', type: 'textarea', required: true }]} />}
    </div>
  );
}
