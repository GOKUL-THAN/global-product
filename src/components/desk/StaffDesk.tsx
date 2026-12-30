'use client';

import { formatDate } from '@/lib/dates';
import type { StaffDay } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

interface Data { days: StaffDay[]; today: StaffDay | null; canCheckIn: boolean; all: boolean }

export default function StaffDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/staff-attendance');

  return (
    <Frame title="Staff Attendance" subtitle={data?.all ? 'When each teacher checked in and out.' : 'Check in when you arrive and out when you leave.'} notice={notice} loading={!data}>
      {data?.canCheckIn && (
        <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
          <p className="flex-1 font-semibold text-gray-900">{!data.today ? 'You have not checked in today.' : data.today.out ? `Today: ${data.today.in} to ${data.today.out}` : `Checked in at ${data.today.in}`}</p>
          {!data.today && <button type="button" disabled={busy} onClick={() => send({ action: 'IN' }, 'Checked in.')} className="btn-primary px-4 py-2 text-sm">Check in</button>}
          {data.today && !data.today.out && <button type="button" disabled={busy} onClick={() => send({ action: 'OUT' }, 'Checked out.')} className="btn-primary px-4 py-2 text-sm">Check out</button>}
        </div>
      )}
      {data?.all && <a href="/api/staff-attendance?format=csv" className="btn-secondary inline-flex px-4 py-2 text-sm">Download spreadsheet (CSV)</a>}
      {!data?.days.length ? <Empty>No attendance recorded yet.</Empty> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-gray-100 text-left text-xs uppercase text-gray-500">{['Date', 'Name', 'In', 'Out'].map((h) => <th key={h} className="px-4 py-2">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-gray-100">
              {data.days.map((d) => (
                <tr key={`${d.userId}${d.date}`}><td className="px-4 py-2">{formatDate(`${d.date}T12:00:00+05:30`)}</td><td className="px-4 py-2">{d.name}</td><td className="px-4 py-2">{d.in}</td><td className="px-4 py-2">{d.out ?? '—'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Frame>
  );
}
