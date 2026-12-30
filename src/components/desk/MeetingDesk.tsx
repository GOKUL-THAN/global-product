'use client';

import { useState } from 'react';
import { formatDate, todayIST } from '@/lib/dates';
import type { MeetingBooking, MeetingSlot } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

type Slot = MeetingSlot & { taken: boolean; booking: MeetingBooking | null };
interface Data { slots: Slot[]; children: { id: string; name: string }[]; canOffer: boolean; canBook: boolean }

export default function MeetingDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/meetings');
  const [form, setForm] = useState({ date: todayIST(), start: '17:00', minutes: 15, count: 4, mode: 'In person' });
  const [child, setChild] = useState('');
  const [note, setNote] = useState('');
  const childId = child || data?.children[0]?.id || '';

  return (
    <Frame title="Parent–Teacher Meetings" subtitle={data?.canBook ? 'Pick a time to talk with your child’s teachers.' : 'Times offered to parents, and who has booked them.'} notice={notice} loading={!data}>
      {data?.canOffer && (
        <form onSubmit={(e) => { e.preventDefault(); send({ action: 'ADD_SLOTS', ...form }, 'Times added.'); }} className="card flex flex-wrap items-end gap-2 p-4 text-sm">
          <label>Date<input type="date" required min={todayIST()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="input-field mt-1" /></label>
          <label>From<input type="time" required value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} className="input-field mt-1" /></label>
          <label>Minutes each<input type="number" min={5} max={120} value={form.minutes} onChange={(e) => setForm({ ...form, minutes: Number(e.target.value) })} className="input-field mt-1 w-24" /></label>
          <label>How many<input type="number" min={1} max={20} value={form.count} onChange={(e) => setForm({ ...form, count: Number(e.target.value) })} className="input-field mt-1 w-24" /></label>
          <label>How<select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className="input-field mt-1"><option>In person</option><option>Online</option><option>Phone</option></select></label>
          <button disabled={busy} className="btn-primary px-4 py-2 text-sm">Offer times</button>
        </form>
      )}

      {data?.canBook && data.children.length > 0 && (
        <div className="card grid gap-2 p-4 sm:grid-cols-2">
          <select value={childId} onChange={(e) => setChild(e.target.value)} aria-label="Child" className="input-field">
            {data.children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What would you like to discuss? (optional)" aria-label="Note" className="input-field" />
        </div>
      )}

      {!data?.slots.length ? <Empty>No meeting times are open.</Empty> : data.slots.map((s) => (
        <div key={s.id} className="card flex flex-wrap items-center gap-3 p-4 text-sm">
          <div className="min-w-0 flex-1">
            <p className="font-bold text-gray-900">{formatDate(`${s.date}T12:00:00+05:30`, { weekday: 'short', day: 'numeric', month: 'short' })} · {s.start} · {s.minutes} min · {s.mode}</p>
            <p className="text-xs text-gray-500">{s.teacherName}</p>
            {s.booking && <p className="text-gray-700">Booked by {s.booking.parentName} for {s.booking.childName}{s.booking.note && ` — ${s.booking.note}`}</p>}
          </div>
          {data.canBook && !s.taken && <button type="button" disabled={busy || !childId} onClick={() => send({ action: 'BOOK', slotId: s.id, childUserId: childId, note }, 'Meeting booked.')} className="btn-primary px-4 py-2 text-xs">Book</button>}
          {!s.booking && s.taken && <span className="text-xs font-bold text-gray-400">Taken</span>}
          {!s.booking && !s.taken && data.canOffer && <span className="text-xs font-bold text-emerald-700">Open</span>}
          {s.booking && <button type="button" onClick={() => window.confirm('Cancel this meeting?') && send({ action: 'CANCEL', slotId: s.id }, 'Cancelled.')} className="text-xs font-semibold text-red-600 hover:underline">Cancel meeting</button>}
          {data.canOffer && <button type="button" onClick={() => window.confirm('Remove this time?') && send({ action: 'DELETE_SLOT', slotId: s.id }, 'Removed.')} className="text-xs font-semibold text-gray-500 hover:underline">Remove time</button>}
        </div>
      ))}
    </Frame>
  );
}
