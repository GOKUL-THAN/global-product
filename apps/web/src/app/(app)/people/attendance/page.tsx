'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, inputCls, useList } from '@/components/ui';
import { StatusBadge } from '@/components/breakdown';
import { hm } from '@/lib/proj';
import { useMe } from '@/lib/me';

const time = (s: string | null) => (s ? new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—');
export default function Attendance() {
  const isHr = useMe().permissions.includes('people.write'); const [month, setMonth] = useState(new Date().toISOString().slice(0, 7)); const [view, setView] = useState<'mine' | 'all'>('mine'); const [fixing, setFixing] = useState(false);
  const mine = useList(() => api(`/people/attendance?month=${month}`), [month]); const all = useList(() => (isHr && view === 'all' ? api(`/people/attendance/summary?month=${month}`) : Promise.resolve(null)), [month, view]);
  const emps = useList(() => (isHr ? api('/people/employees?status=ACTIVE&pageSize=100') : Promise.resolve(null)), []);
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Attendance</h1>{isHr && <button className={btn2} onClick={() => setFixing(true)}>Record / correct attendance</button>}</div>
      <div className="flex flex-wrap items-center gap-2"><input type="month" aria-label="Month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className={inputCls + ' max-w-[10rem]'} />{isHr && <select aria-label="View" value={view} onChange={(e) => setView(e.target.value as any)} className={inputCls + ' max-w-[12rem]'}><option value="mine">My attendance</option><option value="all">Everyone (summary)</option></select>}</div>
      {view === 'mine' ? <>{mine.data && <p className="text-sm text-muted">Present {mine.data.totals.present} · Absent {mine.data.totals.absent} · Leave {mine.data.totals.leave} · Worked {hm(mine.data.totals.workedMinutes)}</p>}
        <DataTable rows={mine.data?.days ?? null} error={mine.error} columns={[{ header: 'Date', cell: (d: any) => d.date }, { header: 'Status', cell: (d: any) => <StatusBadge status={d.status} label={d.status.replace(/_/g, ' ')} /> }, { header: 'In', cell: (d: any) => time(d.checkInAt) }, { header: 'Out', cell: (d: any) => time(d.checkOutAt) }, { header: 'Worked', cell: (d: any) => (d.workedMinutes ? hm(d.workedMinutes) : '—') }, { header: 'Note', cell: (d: any) => d.note ?? '' }]} /></> :
        <DataTable rows={all.data?.rows ?? null} error={all.error} columns={[{ header: 'Code', cell: (r: any) => r.code }, { header: 'Name', cell: (r: any) => r.fullName }, { header: 'Present', cell: (r: any) => r.present }, { header: 'Absent', cell: (r: any) => r.absent }, { header: 'Leave', cell: (r: any) => r.leave }, { header: 'Worked', cell: (r: any) => hm(r.workedMinutes) }]} />}
      {fixing && <FormModal title="Record attendance" onClose={() => setFixing(false)} onSubmit={async (v) => { await post('/people/attendance/regularize', { employeeId: v.employeeId, date: v.date, checkIn: `${v.date}T${v.inTime}:00`, checkOut: v.outTime ? `${v.date}T${v.outTime}:00` : undefined, note: v.note }); mine.reload(); }}
        fields={[{ name: 'employeeId', label: 'Employee', type: 'select', required: true, options: (emps.data?.items ?? []).map((e: any) => ({ value: e.id, label: e.fullName })) }, { name: 'date', label: 'Date', type: 'date', required: true }, { name: 'inTime', label: 'Check-in time (24h, HH:MM)', required: true }, { name: 'outTime', label: 'Check-out time (HH:MM)' }, { name: 'note', label: 'Reason for correction', required: true }]} />}
    </div>
  );
}
