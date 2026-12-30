'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, FormModal, inputCls, useList } from '@/components/ui';
import { thisMonth } from '@/lib/format';

export default function Shifts() {
  const shifts = useList<any>(() => api('/people/shifts'), []); const [adding, setAdding] = useState(false); const [month, setMonth] = useState(thisMonth());
  const late = useList<any>(() => api(`/people/late-arrivals?month=${month}`), [month]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Shifts</h1><button className={btn} onClick={() => setAdding(true)}>New shift</button></div>
      <p className="text-sm text-muted">Assign a shift on each employee’s page.</p>
      <DataTable rows={shifts.data} error={shifts.error} empty="No shifts yet" columns={[{ header: 'Name', cell: (s: any) => s.name }, { header: 'Starts', cell: (s: any) => s.startTime }, { header: 'Ends', cell: (s: any) => s.endTime }, { header: 'Grace (min)', cell: (s: any) => s.graceMinutes }]} />
      <section className="space-y-2"><h2 className="font-medium">Late arrivals</h2><input aria-label="Month" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className={inputCls + ' max-w-[12rem]'} />
        <DataTable rows={late.data} error={late.error} empty="No late arrivals" columns={[{ header: 'Date', cell: (r: any) => r.date }, { header: 'Employee', cell: (r: any) => r.employee }, { header: 'Shift', cell: (r: any) => r.shift }, { header: 'Checked in', cell: (r: any) => r.checkIn }, { header: 'Minutes late', cell: (r: any) => r.lateMinutes }]} /></section>
      {adding && <FormModal title="New shift" onClose={() => setAdding(false)} initial={{ startTime: '09:30', endTime: '18:30' }} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'startTime', label: 'Start (HH:MM)', required: true }, { name: 'endTime', label: 'End (HH:MM)', required: true }, { name: 'grace', label: 'Grace minutes', type: 'number' }]}
        onSubmit={async (v) => { await post('/people/shifts', { name: v.name, startTime: v.startTime, endTime: v.endTime, graceMinutes: v.grace ? Number(v.grace) : undefined }); shifts.reload(); }} />}
    </div>
  );
}
