'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, Kpi, useList } from '@/components/ui';
import { MyDetails } from '@/components/my-details';

export default function PeopleDashboard() {
  const { data: d, error, reload } = useList(() => api('/people/dashboard'), []); const [err, setErr] = useState('');
  // The location is sent only for check-in; the organization's rule decides whether it matters.
  const here = () => new Promise<{ latitude?: number; longitude?: number }>((done) => { if (!navigator.geolocation) return done({}); navigator.geolocation.getCurrentPosition((p) => done({ latitude: p.coords.latitude, longitude: p.coords.longitude }), () => done({}), { timeout: 5000 }); });
  const act = async (path: string) => { setErr(''); try { await post(path, path.endsWith('check-in') ? await here() : undefined); reload(); } catch (e) { setErr(errMsg(e)); } };
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!d) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-6"><h1 className="text-2xl font-semibold">People dashboard</h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4"><Kpi label="Active employees" value={d.headcount} /><Kpi label="On leave today" value={d.onLeaveToday} /><Kpi label="Leave awaiting my decision" value={d.pendingApprovals} />
        <Kpi label="Next holiday" value={d.nextHoliday ? `${d.nextHoliday.name} · ${d.nextHoliday.date}` : '—'} /></section>
      <section className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-2 font-medium">Today · {d.today}</h2>
        {!d.linked ? <p className="text-sm text-slate-500">Your login is not linked to an employee record yet, so attendance and leave are unavailable. Ask HR to link it.</p> :
          <div className="flex items-center gap-3 text-sm"><button className={btn} disabled={d.checkedIn} onClick={() => act('/people/attendance/check-in')}>Check in</button><button className={btn} disabled={!d.checkedIn || d.checkedOut} onClick={() => act('/people/attendance/check-out')}>Check out</button>
            <span className="text-slate-600">{d.checkedOut ? 'Checked out for today' : d.checkedIn ? 'Checked in' : 'Not checked in'}</span><Link className="text-indigo-600" href="/people/leave">Request leave →</Link></div>}
        {err && <p role="alert" className="mt-2 text-sm text-red-600">{err}</p>}</section>
      {d.linked && <MyDetails />}
    </div>
  );
}
