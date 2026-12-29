'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, useList } from '@/components/ui';
import { csv, Section, useRun } from '@/components/feature';
import { useMe } from '@/lib/me';
import { formatDateTime, timeZoneOptions } from '@/lib/format';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const minutes = (t: string) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1] ?? 0);
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export default function Bookings() {
  const services = useList<any>(() => api('/bookings/services'), []);
  const bookings = useList<any>(() => api('/bookings'), []);
  const me = useMe();
  const people = useList<any>(() => api('/chat/people').catch(() => []), []);
  const [edit, setEdit] = useState<any>(null);
  const reload = () => { services.reload(); bookings.reload(); };
  const { run, note } = useRun(reload);
  const users = (people.data ?? []).map((p: any) => ({ value: p.id, label: p.fullName }));
  const name = (id: string) => users.find((u: any) => u.value === id)?.label ?? '…';
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Bookings</h1>
      {note}
      <Section title="Services" action={<button className={btn} onClick={() => setEdit({})}>New service</button>}>
        <DataTable rows={services.data} error={services.error} empty="No services yet" columns={[
          { header: 'Service', cell: (r: any) => r.name }, { header: 'Length', cell: (r: any) => `${r.durationMinutes} min` }, { header: 'Open', cell: (r: any) => `${r.weekdays.map((d: number) => DAYS[d]).join(' ')} ${clock(r.startMinute)}–${clock(r.endMinute)}${r.timeZone ? ` ${r.timeZone}` : ''}` },
          { header: 'Booking page', cell: (r: any) => (r.active ? <a className="text-accent-text" href={`/book/${r.publicToken}`} target="_blank">open</a> : 'off') },
          { header: '', key: 'a', cell: (r: any) => <button className={btn2} onClick={() => setEdit(r)}>Edit</button> },
        ]} />
      </Section>
      <Section title="Appointments">
        <DataTable rows={bookings.data} error={bookings.error} empty="No bookings" columns={[
          { header: 'When', cell: (r: any) => formatDateTime(r.startAt) }, { header: 'Who', cell: (r: any) => `${r.name} (${r.email})` }, { header: 'With', cell: (r: any) => name(r.staffId) }, { header: 'Status', cell: (r: any) => r.status },
          { header: '', key: 'a', cell: (r: any) => r.status === 'BOOKED' && <span className="space-x-2">{[['COMPLETED', 'Done'], ['NO_SHOW', 'No show'], ['CANCELLED', 'Cancel']].map(([s, label]) => <button key={s} className={btn2} onClick={() => run(() => post(`/bookings/${r.id}/status`, { status: s }))}>{label}</button>)}</span> },
        ]} />
      </Section>
      {edit && <FormModal title={edit.id ? 'Edit service' : 'New service'} onClose={() => setEdit(null)}
        initial={edit.id ? { name: edit.name, durationMinutes: String(edit.durationMinutes), staffIds: edit.staffIds.join('\n'), weekdays: edit.weekdays.join('\n'), start: clock(edit.startMinute), end: clock(edit.endMinute), zone: edit.timeZone ?? '', active: edit.active ? 'yes' : 'no' } : { durationMinutes: '30', start: '09:00', end: '17:00', zone: me.businessTimeZone, weekdays: '1\n2\n3\n4\n5', active: 'yes' }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'durationMinutes', label: 'Minutes', type: 'number', required: true }, { name: 'staffIds', label: 'Staff', type: 'multiselect', options: users, required: true }, { name: 'weekdays', label: 'Days', type: 'multiselect', options: DAYS.map((d, i) => ({ value: String(i), label: d })) }, { name: 'start', label: 'Opens (HH:MM)', required: true }, { name: 'end', label: 'Closes (HH:MM)', required: true }, { name: 'zone', label: 'Time zone of these hours', type: 'select', required: true, options: timeZoneOptions().map((z) => ({ value: z, label: z })) }, { name: 'active', label: 'Taking bookings', type: 'select', required: true, options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] }]}
        onSubmit={async (v) => {
          const body = { name: v.name, durationMinutes: Number(v.durationMinutes), staffIds: csv(v.staffIds), weekdays: csv(v.weekdays).map(Number), startMinute: minutes(v.start), endMinute: minutes(v.end), timeZone: v.zone, active: v.active === 'yes' };
          await (edit.id ? api(`/bookings/services/${edit.id}`, { method: 'PATCH', body: JSON.stringify(body) }) : post('/bookings/services', body)); reload();
        }} />}
    </div>
  );
}
