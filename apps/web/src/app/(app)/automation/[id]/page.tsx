'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, useList } from '@/components/ui';
import { FlowBuilder } from '@/components/flow-builder';
import { useMe } from '@/lib/me';

export default function FlowDetail() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const me = useMe();
  const flows = useList(() => api('/automation/flows'), [id]); const runs = useList(() => api(`/automation/flows/${id}/runs`), [id]);
  const [editing, setEditing] = useState(false); const [err, setErr] = useState('');
  if (flows.error) return <p role="alert" className="text-red-600">{flows.error}</p>;
  if (!flows.data) return <p className="text-slate-500">Loading…</p>;
  const f = flows.data.find((x: any) => x.id === id);
  if (!f) return <p role="alert" className="text-red-600">Flow not found</p>;
  const control = me.permissions.includes('automation.write') && (f.mine || me.permissions.includes('automation.admin'));
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); flows.reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <Link href="/automation" className="text-sm text-indigo-600">← Flows</Link>
      <h1 className="text-2xl font-semibold">{f.name} <span className="text-base font-normal text-slate-500">{f.isActive ? 'On' : 'Off'}</span></h1>
      <p className="text-sm text-slate-600">When {f.triggerLabel.toLowerCase()} · owner {f.owner} · {f.actions.length} action(s)</p>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      {control && <div className="flex gap-2">
        {f.mine && <button className={btn} onClick={() => setEditing(true)}>Edit</button>}
        {(f.isActive || f.mine) && <button className={btn2} onClick={() => act(() => api(`/automation/flows/${id}/active`, { method: 'PATCH', body: JSON.stringify({ isActive: !f.isActive }) }))}>{f.isActive ? 'Switch off' : 'Switch on'}</button>}
        <button className={btn2} onClick={async () => { if (!confirm('Delete this flow and its history?')) return; try { await api(`/automation/flows/${id}`, { method: 'DELETE' }); router.push('/automation'); } catch (e) { setErr(errMsg(e)); } }}>Delete</button></div>}
      <div className="flex items-center justify-between"><h2 className="font-medium">Run history</h2><button className={btn2} onClick={() => { runs.reload(); flows.reload(); }}>Refresh</button></div>
      <DataTable rows={runs.data} error={runs.error} loading empty="This flow has not run yet" columns={[
        { header: 'When', cell: (r: any) => new Date(r.createdAt).toLocaleString() }, { header: 'Result', cell: (r: any) => (r.status === 'PENDING' && r.attempts ? 'Retrying' : r.status) }, { header: 'Detail', cell: (r: any) => r.detail ?? '—' }]} />
      {editing && <FlowBuilder flow={f} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); flows.reload(); }} />}
    </div>
  );
}
