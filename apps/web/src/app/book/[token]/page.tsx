'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inputCls } from '@/components/ui';

export default function BookAppointment() {
  const { token } = useParams<{ token: string }>();
  const [info, setInfo] = useState<any>(null); const [date, setDate] = useState(''); const [slots, setSlots] = useState<string[]>([]); const [slot, setSlot] = useState('');
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [err, setErr] = useState(''); const [done, setDone] = useState('');
  useEffect(() => { api(`/public/bookings/${token}`, { auth: false }).then(setInfo).catch((e) => setErr(errMsg(e))); }, [token]);
  const loadSlots = (d: string) => api(`/public/bookings/${token}/slots?date=${d}`, { auth: false }).then((r) => setSlots(r.slots)).catch((e) => setErr(errMsg(e)));
  useEffect(() => { setSlot(''); setSlots([]); if (date) loadSlots(date); /* eslint-disable-next-line */ }, [date]);
  async function book(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    try { await post(`/public/bookings/${token}`, { startAt: slot, name, email }, false); setDone(new Date(slot).toLocaleString()); }
    catch (x) { setErr(errMsg(x)); setSlot(''); loadSlots(date); }
  }
  if (done) return <p role="status" className="p-10 text-center">You are booked for {done}.</p>;
  if (!info) return <p role={err ? 'alert' : undefined} className="p-10 text-center text-slate-600">{err || 'Loading…'}</p>;
  return (
    <main className="mx-auto max-w-md space-y-4 p-8">
      <h1 className="text-2xl font-semibold">{info.name}</h1><p className="text-sm text-slate-600">{info.business} · {info.durationMinutes} minutes · times shown in your time zone</p>
      <label className="block text-sm">Day<input type="date" min={new Date().toISOString().slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></label>
      {date && !slots.length && <p className="text-sm text-slate-500">No free times that day.</p>}
      <div className="flex flex-wrap gap-2">{slots.map((s) => <button key={s} type="button" aria-pressed={slot === s} className={slot === s ? btn : btn2} onClick={() => setSlot(s)}>{new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</button>)}</div>
      {slot && <form onSubmit={book} className="space-y-3"><label className="block text-sm">Your name<input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></label><label className="block text-sm">Email<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} /></label><button className={btn}>Confirm booking</button></form>}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
    </main>
  );
}
