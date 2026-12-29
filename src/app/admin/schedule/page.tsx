import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { hasPermission } from '@/lib/rbac';
import { formatDate } from '@/lib/dates';
import { getSchedule } from '@/lib/schedule';
import ScheduleList from '@/components/schedule/ScheduleList';
import ScheduleManager from './ScheduleManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Schedule & events — Admin', robots: { index: false, follow: false } };

export default async function AdminSchedulePage() {
  const user = await getCurrentUser();
  if (!user) return null;
  if (!hasPermission(user.role, 'monitoring:read')) redirect('/');

  const [events, registrations] = await Promise.all([
    getSchedule({ role: 'academy' }),
    prisma.activityRegistration.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { activity: { select: { title: true } } } }),
  ]);

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1>Schedule &amp; events</h1>
        <p className="admin-subtitle">Everything students and teachers have coming up. Add batches and timetable slots under <Link href="/tuitions" className="font-semibold text-blue-700">Tuitions &amp; Batches</Link>.</p>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="px-4 pt-4 font-display font-bold text-slate-900">Activity registrations</h2>
        {registrations.length === 0 ? <p className="p-4 text-sm text-slate-500">No registrations yet.</p> : (
          <table className="w-full text-sm">
            <thead><tr>{['Registered', 'Activity', 'Student', 'Email', 'Phone', 'Status'].map((h) => <th key={h} className="px-4 py-2 text-left">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {registrations.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-2">{formatDate(r.createdAt)}</td>
                  <td className="px-4 py-2">{r.activity.title}</td>
                  <td className="px-4 py-2">{r.userId ? <Link href={`/users/${r.userId}/record`} className="font-semibold text-blue-700">{r.studentName}</Link> : r.studentName}</td>
                  <td className="px-4 py-2">{r.email}</td>
                  <td className="px-4 py-2">{r.phone || '—'}</td>
                  <td className="px-4 py-2">{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {hasPermission(user.role, 'tuitions:manage') && <ScheduleManager />}

      <ScheduleList events={events} />
    </div>
  );
}
