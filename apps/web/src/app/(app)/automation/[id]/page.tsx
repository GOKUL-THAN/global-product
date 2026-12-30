'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, useList, Badge, ErrorNote, Loading, btnDanger } from '@/components/ui';
import { FlowBuilder } from '@/components/flow-builder';
import { useMe } from '@/lib/me';
import { formatDateTime } from '@/lib/format';

export default function FlowDetail() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const me = useMe();
  const flows = useList(() => api('/automation/flows'), [id]); const runs = useList(() => api(`/automation/flows/${id}/runs`), [id]);
  const [editing, setEditing] = useState(false); const [err, setErr] = useState('');
  if (flows.error) return <ErrorNote>{flows.error}</ErrorNote>;
  if (!flows.data) return <Loading />;
  const f = flows.data.find((x: any) => x.id === id);
  if (!f) return <ErrorNote>Flow not found</ErrorNote>;
  const control = me.permissions.includes('automation.write') && (f.mine || me.permissions.includes('automation.admin'));
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); flows.reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <Link href="/automation" className="text-sm text-accent-text">← Flows</Link>
      <h1 className="text-2xl font-semibold">{f.name} <Badge tone={f.isActive ? 'success' : 'neutral'}>{f.isActive ? 'On' : 'Off'}</Badge></h1>
      <p className="text-sm text-muted">When {f.triggerLabel.toLowerCase()} · owner {f.owner} · {f.actions.length} action(s)</p>
      <ErrorNote>{err}</ErrorNote>
      {control && <div className="flex flex-wrap gap-2">
        {f.mine && <button className={btn} onClick={() => setEditing(true)}>Edit</button>}
        {(f.isActive || f.mine) && <button className={btn2} onClick={() => act(() => api(`/automation/flows/${id}/active`, { method: 'PATCH', body: JSON.stringify({ isActive: !f.isActive }) }))}>{f.isActive ? 'Switch off' : 'Switch on'}</button>}
        <button className={btnDanger} onClick={async () => { if (!confirm('Delete this flow and its history?')) return; try { await api(`/automation/flows/${id}`, { method: 'DELETE' }); router.push('/automation'); } catch (e) { setErr(errMsg(e)); } }}>Delete</button></div>}
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">Run history</h2><button className={btn2} onClick={() => { runs.reload(); flows.reload(); }}>Refresh</button></div>
      <DataTable rows={runs.data} error={runs.error} loading empty="This flow has not run yet" columns={[
        { header: 'When', cell: (r: any) => formatDateTime(r.createdAt) }, { header: 'Result', cell: (r: any) => <Badge tone={r.status === 'FAILED' ? 'danger' : r.status === 'PENDING' ? 'warn' : 'neutral'}>{r.status === 'PENDING' && r.attempts ? 'Retrying' : r.status}</Badge> }, { header: 'Detail', cell: (r: any) => r.detail ?? '—' }]} />
      {editing && <FlowBuilder flow={f} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); flows.reload(); }} />}
    </div>
  );
}
