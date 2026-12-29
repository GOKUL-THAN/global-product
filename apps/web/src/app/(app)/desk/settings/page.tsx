'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, card, ErrorNote, errMsg, FormModal, inputCls, useList } from '@/components/ui';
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
        <div className="overflow-x-auto"><table className="text-sm"><thead><tr className="text-start text-faint"><th className="pe-4">Priority</th><th className="pe-4">First response</th><th>Resolution</th></tr></thead><tbody>{(sla.data ?? []).map((p: any) => <tr key={p.priority}><td className="pe-4 py-1">{p.priority}</td>
          <td className="pe-4"><input aria-label={`${p.priority} first response minutes`} disabled={!isAdmin} type="number" value={cur(p).f} onChange={(e) => setVals({ ...vals, [p.priority]: { ...cur(p), f: e.target.value } })} className={inputCls + ' w-28'} /></td>
          <td><input aria-label={`${p.priority} resolution minutes`} disabled={!isAdmin} type="number" value={cur(p).r} onChange={(e) => setVals({ ...vals, [p.priority]: { ...cur(p), r: e.target.value } })} className={inputCls + ' w-28'} /></td></tr>)}</tbody></table></div>
        {isAdmin ? <button className={btn + ' mt-2'} onClick={save}>Save SLA policies</button> : <p className="text-xs text-faint">Only Desk admins can change SLA targets.</p>}
        {err && <div className="mt-2"><ErrorNote>{err}</ErrorNote></div>}{msg && <p role="status" className="mt-2 text-sm text-success">{msg}</p>}</section>
      <DeskOptions isAdmin={isAdmin} />
      {isAdmin && <DeskChannels />}
      {canWrite && <section><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">Canned replies</h2><button className={btn} onClick={() => setAdding(true)}>New canned reply</button></div>
        <ul className="space-y-1 text-sm">{(canned.data ?? []).map((c: any) => <li key={c.id} className={`${card} flex justify-between gap-2 p-2`}><span className="min-w-0 break-words"><b>{c.name}</b> — {c.body.slice(0, 80)}</span><button className="text-danger" onClick={async () => { await api(`/desk/canned/${c.id}`, { method: 'DELETE' }); canned.reload(); }}>Delete</button></li>)}{!canned.data?.length && <li className="text-faint">None yet.</li>}</ul></section>}
      {adding && <FormModal title="New canned reply" onClose={() => setAdding(false)} onSubmit={async (v) => { await post('/desk/canned', v); canned.reload(); }} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'body', label: 'Text', type: 'textarea', required: true }]} />}
    </div>
  );
}
