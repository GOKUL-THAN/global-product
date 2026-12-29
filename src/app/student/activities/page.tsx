'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Trophy } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface Activity {
  id: string; title: string; category: string; description: string; eligibility: string | null;
  scheduleText: string | null; location: string | null; capacity: number | null; registrationOpen: boolean;
  registrations: { status: string }[]; _count: { registrations: number };
}

export default function ActivitiesPage() {
  const [activities, setActivities] = useState<Activity[] | null>(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<NoticeState>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<{ activities: Activity[] }>('/api/student/activities');
    if (res.ok) setActivities(res.data.activities);
    else {
      setActivities([]);
      setNotice({ type: 'error', message: res.error });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const change = async (activityId: string, cancel: boolean) => {
    setBusy(activityId);
    setNotice(null);
    const res = await apiRequest('/api/student/activities', 'POST', { activityId, cancel });
    setNotice(res.ok ? { type: 'success', message: cancel ? 'Registration withdrawn.' : 'You are registered.' } : { type: 'error', message: res.error });
    await load();
    setBusy('');
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Activities &amp; Events</h1>
        <p className="mt-1 text-sm text-gray-500">Competitions, clubs and workshops you can join.</p>
      </div>

      <Notice notice={notice} />

      {!activities ? (
        <div className="card p-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-600" /></div>
      ) : activities.length === 0 ? (
        <div className="card p-10 text-center text-gray-500"><Trophy className="mx-auto mb-3 h-10 w-10 text-brand-600" />No activities are open right now.</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {activities.map((a) => {
            const mine = a.registrations[0];
            const full = a.capacity !== null && a._count.registrations >= a.capacity;
            return (
              <article key={a.id} className="card flex flex-col gap-2 p-5 text-sm">
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-700">{a.category.replace(/_/g, ' ')}</p>
                <h2 className="font-display font-bold text-gray-900">{a.title}</h2>
                <p className="whitespace-pre-line text-gray-600">{a.description}</p>
                <p className="text-xs text-gray-500">{[a.scheduleText, a.location, a.eligibility, a.capacity !== null && `${a._count.registrations}/${a.capacity} places taken`].filter(Boolean).join(' · ')}</p>
                <div className="mt-auto pt-2">
                  {mine ? (
                    <div className="flex items-center gap-3">
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">{mine.status}</span>
                      {mine.status === 'REGISTERED' && <button type="button" disabled={busy === a.id} onClick={() => change(a.id, true)} className="text-xs font-semibold text-red-600 hover:underline">Withdraw</button>}
                    </div>
                  ) : (
                    <button type="button" disabled={busy === a.id || full || !a.registrationOpen} onClick={() => change(a.id, false)} className="btn-primary px-4 py-2 text-xs">
                      {!a.registrationOpen ? 'Registration closed' : full ? 'Full' : 'Register'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
