'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, inr, useList } from '@/components/ui';
import { StatusBadge } from '@/components/breakdown';
import { paise, useRun } from '@/components/feature';
import { useMe } from '@/lib/me';

export default function Referrals() {
  const isAdmin = useMe().permissions.includes('recruit.admin');
  const [adding, setAdding] = useState(false);
  const list = useList<any>(() => api('/recruit/referrals'), []);
  const apps = useList<any>(() => api('/recruit/applications'), []);
  const emps = useList<any>(() => api('/people/employees?status=ACTIVE&pageSize=100').catch(() => ({ items: [] })), []);
  const { run, note } = useRun(list.reload);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Referrals</h1><button className={btn} onClick={() => setAdding(true)}>Record referral</button></div>
      {note}
      <DataTable rows={list.data?.items ?? null} error={list.error} empty="No referrals yet" columns={[
        { header: 'Candidate', cell: (r: any) => r.candidate }, { header: 'Job', cell: (r: any) => r.job }, { header: 'Stage', cell: (r: any) => <StatusBadge status={r.stage} /> }, { header: 'Referred by', cell: (r: any) => r.referrer },
        { header: 'Bonus', cell: (r: any) => inr(Number(r.amountPaise)) }, { header: 'Status', cell: (r: any) => <StatusBadge status={r.status} /> },
        { header: '', key: 'a', cell: (r: any) => isAdmin && r.status === 'PENDING' && <button className={btn2} onClick={() => run(() => post(`/recruit/referrals/${r.id}/approve`), 'Approved: it will be paid with payroll')}>Approve bonus</button> },
      ]} />
      {adding && <FormModal title="Record referral" onClose={() => setAdding(false)} onSubmit={async (v) => { await post('/recruit/referrals', { applicationId: v.applicationId, referrerEmployeeId: v.referrer, amountPaise: paise(v.amount) }); list.reload(); }}
        fields={[{ name: 'applicationId', label: 'Application', type: 'select', required: true, options: (apps.data ?? []).map((a: any) => ({ value: a.id, label: `${a.candidate.fullName} — ${a.job.title}` })) },
          { name: 'referrer', label: 'Referred by', type: 'select', required: true, options: (emps.data?.items ?? []).map((e: any) => ({ value: e.id, label: e.fullName })) },
          { name: 'amount', label: 'Bonus (₹)', type: 'number', required: true }]} />}
    </div>
  );
}
