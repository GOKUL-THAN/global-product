'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inputCls, Kpi, Modal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

const days = (h: number) => `${h / 2} day${h === 2 ? '' : 's'}`;
export default function Leave() {
  const me = useMe(); const isAdmin = me.permissions.includes('people.admin'); const isHr = me.permissions.includes('people.write');
  const [scope, setScope] = useState<'mine' | 'team' | 'all'>('mine'); const [requesting, setRequesting] = useState(false); const [deciding, setDeciding] = useState<any>(null); const [note, setNote] = useState(''); const [typing, setTyping] = useState(false);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const bal = useList(() => api('/people/leave/balances'), [requesting, msg]); const types = useList(() => api('/people/leave/types'), [typing]);
  const reqs = useList(() => api(`/people/leave/requests?scope=${scope}&pageSize=50`), [scope, msg, requesting]);
  async function run(fn: () => Promise<unknown>, ok: string) { setErr(''); setMsg(''); try { await fn(); setMsg(ok); setDeciding(null); setNote(''); } catch (e) { setErr(errMsg(e)); } }
  const decide = (action: 'approve' | 'reject') => run(() => post(`/people/leave/requests/${deciding.id}/decision`, { action, note: note || undefined }), `Request ${action === 'approve' ? 'approved' : 'rejected'}`);
  return (
    <div className="space-y-4"><div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Leave</h1><span className="space-x-2">{isAdmin && <button className={btn2} onClick={() => setTyping(true)}>New leave type</button>}{isAdmin && <button className={btn2} onClick={() => run(() => post('/people/leave/allocate', { year: new Date().getFullYear() }), 'Balances allocated for all active employees')}>Allocate this year</button>}<button className={btn} onClick={() => setRequesting(true)}>Request leave</button></span></div>
      {bal.error ? <p className="text-sm text-slate-500">{bal.error}</p> : <section className="grid grid-cols-2 gap-4 md:grid-cols-4">{(bal.data?.items ?? []).map((b: any) => <Kpi key={b.leaveTypeId} label={`${b.name} — available (${days(b.usedHalfDays)} used)`} value={b.availableHalfDays / 2} />)}</section>}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}{msg && <p role="status" className="text-sm text-green-700">{msg}</p>}
      <div role="tablist" className="flex gap-1 border-b">{(['mine', 'team', ...(isHr ? ['all'] : [])] as const).map((s) => <button key={s} role="tab" aria-selected={scope === s} onClick={() => setScope(s as any)} className={`px-3 py-2 text-sm ${scope === s ? 'border-b-2 border-indigo-600 font-medium text-indigo-700' : 'text-slate-600'}`}>{s === 'mine' ? 'My requests' : s === 'team' ? 'My team' : 'Everyone'}</button>)}</div>
      <DataTable rows={reqs.data?.items ?? null} error={reqs.error} empty="No leave requests"
        columns={[{ header: 'Employee', cell: (r: any) => r.employee?.fullName }, { header: 'Type', cell: (r: any) => r.leaveType }, { header: 'From', cell: (r: any) => r.startDate.slice(0, 10) }, { header: 'To', cell: (r: any) => r.endDate.slice(0, 10) }, { header: 'Days', cell: (r: any) => (r.halfDay ? 'Half day' : days(r.halfDays)) }, { header: 'Reason', cell: (r: any) => r.reason ?? '' }, { header: 'Status', cell: (r: any) => <span title={r.decisionNote ?? ''}>{r.status}</span> },
          { header: '', cell: (r: any) => <span className="space-x-3">{r.status === 'PENDING' && scope !== 'mine' && <button className="text-indigo-600" onClick={() => setDeciding(r)}>Review</button>}{['PENDING', 'APPROVED'].includes(r.status) && <button className="text-red-600" onClick={() => run(() => post(`/people/leave/requests/${r.id}/cancel`), 'Request cancelled')}>Cancel</button>}</span> }]} />
      {requesting && <FormModal title="Request leave" onClose={() => setRequesting(false)} submitLabel="Submit request" initial={{ halfDay: 'false' }}
        onSubmit={async (v) => { await post('/people/leave/requests', { leaveTypeId: v.leaveTypeId, startDate: v.startDate, endDate: v.halfDay === 'true' ? v.startDate : v.endDate ?? v.startDate, halfDay: v.halfDay === 'true', reason: v.reason }); setMsg('Leave requested'); }}
        fields={[{ name: 'leaveTypeId', label: 'Leave type', type: 'select', required: true, options: (types.data ?? []).filter((t: any) => t.isActive).map((t: any) => ({ value: t.id, label: t.name })) }, { name: 'startDate', label: 'From', type: 'date', required: true }, { name: 'endDate', label: 'To', type: 'date' }, { name: 'halfDay', label: 'Duration', type: 'select', options: [{ value: 'false', label: 'Full day(s)' }, { value: 'true', label: 'Half day (uses From date only)' }] }, { name: 'reason', label: 'Reason' }]} />}
      {typing && <FormModal title="New leave type" onClose={() => setTyping(false)} initial={{ paid: 'true' }} onSubmit={async (v) => { await post('/people/leave/types', { code: v.code.toUpperCase(), name: v.name, paid: v.paid === 'true', annualHalfDays: v.days ? Math.round(Number(v.days) * 2) : 0, carryForwardHalfDays: v.carry ? Math.round(Number(v.carry) * 2) : 0, accrual: v.accrual || 'YEARLY' }); }}
        fields={[{ name: 'code', label: 'Code (capital letters)', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'paid', label: 'Paid?', type: 'select', options: [{ value: 'true', label: 'Paid' }, { value: 'false', label: 'Unpaid (loss of pay)' }] }, { name: 'days', label: 'Days per year', type: 'number' }, { name: 'carry', label: 'Most unused days to carry into next year', type: 'number' }, { name: 'accrual', label: 'Earned', type: 'select', options: [{ value: 'YEARLY', label: 'All at the start of the year' }, { value: 'MONTHLY', label: 'Month by month' }] }]} />}
      {deciding && <Modal title="Review leave request" onClose={() => setDeciding(null)}><p className="mb-2 text-sm">{deciding.employee?.fullName}: {deciding.startDate.slice(0, 10)} → {deciding.endDate.slice(0, 10)} ({deciding.halfDay ? 'half day' : days(deciding.halfDays)})</p>
        <label className="block text-sm">Note (required to reject)<input aria-label="Decision note" value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></label>
        <div className="mt-3 flex justify-end gap-2"><button className={btn2} disabled={note.trim().length < 2} onClick={() => decide('reject')}>Reject</button><button className={btn} onClick={() => decide('approve')}>Approve</button></div></Modal>}
    </div>
  );
}
