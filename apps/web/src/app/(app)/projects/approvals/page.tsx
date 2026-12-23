'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, Modal, useList } from '@/components/ui';
import { hm } from '@/lib/proj';

export default function Approvals() {
  const [sel, setSel] = useState<string[]>([]); const [rejecting, setRejecting] = useState(false); const [reason, setReason] = useState(''); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api('/projects/time?scope=all&status=SUBMITTED&pageSize=100'), []);
  async function review(action: 'approve' | 'reject') {
    setErr(''); setMsg('');
    try { const r = await post('/projects/time/review', { ids: sel, action, reason: action === 'reject' ? reason : undefined }); setMsg(`${r.approved ?? r.rejected} entr${(r.approved ?? r.rejected) === 1 ? 'y' : 'ies'} ${action === 'approve' ? 'approved' : 'rejected'}`); setSel([]); setRejecting(false); setReason(''); reload(); } catch (e) { setErr(errMsg(e)); setRejecting(false); }
  }
  const rows = data?.items ?? null;
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Time approvals</h1>
      <p className="text-sm text-slate-600">Submitted time on projects you manage. You cannot approve your own time unless you are a Projects admin.</p>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}{msg && <p role="status" className="text-sm text-green-700">{msg}</p>}
      <DataTable rows={rows} error={error} empty="Nothing is waiting for approval"
        columns={[{ header: '', cell: (e: any) => <input type="checkbox" aria-label={`Select ${e.userName} ${e.date.slice(0, 10)}`} checked={sel.includes(e.id)} onChange={(ev) => setSel(ev.target.checked ? [...sel, e.id] : sel.filter((x) => x !== e.id))} /> },
          { header: 'Person', cell: (e: any) => e.userName }, { header: 'Date', cell: (e: any) => e.date.slice(0, 10) }, { header: 'Project', cell: (e: any) => e.project?.name }, { header: 'Time', cell: (e: any) => hm(e.minutes) }, { header: 'Billable', cell: (e: any) => (e.billable ? 'Yes' : 'No') }, { header: 'Note', cell: (e: any) => e.note ?? '' }]} />
      <div className="flex gap-2"><button className={btn} disabled={!sel.length} onClick={() => review('approve')}>Approve selected ({sel.length})</button><button className={btn2} disabled={!sel.length} onClick={() => setRejecting(true)}>Reject selected</button>
        <button className={btn2} disabled={!rows?.length} onClick={() => setSel((rows ?? []).map((e: any) => e.id))}>Select all</button></div>
      {rejecting && <Modal title="Reject time" onClose={() => setRejecting(false)}><label className="block text-sm">Reason (shown to the person) *<input aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} /></label>
        <div className="mt-3 flex justify-end gap-2"><button className={btn2} onClick={() => setRejecting(false)}>Cancel</button><button className={btn} disabled={reason.trim().length < 2} onClick={() => review('reject')}>Reject</button></div></Modal>}
    </div>
  );
}
