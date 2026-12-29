import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getSchedule } from '@/lib/schedule';
import { childName, getParentLinkedChildren } from '@/lib/parentData';
import ScheduleList from '@/components/schedule/ScheduleList';
import NoChildren from '../NoChildren';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Schedule — Parent Portal' };

export default async function ParentSchedulePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const links = await getParentLinkedChildren(user.id, { user: childName });
  const schedules = await Promise.all(links.map(async (link) => ({
    id: link.id,
    name: `${link.student.user.firstName} ${link.student.user.lastName}`,
    events: await getSchedule({ role: 'student', userId: link.student.userId }),
  })));

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Schedule</h1>
        <p className="mt-1 text-sm text-gray-500">Your children&apos;s classes, deadlines and holidays for the next two weeks.</p>
      </div>
      {!schedules.length && <NoChildren />}
      {schedules.map((child) => (
        <section key={child.id} className="space-y-3">
          <h2 className="font-display text-lg font-bold text-gray-900">{child.name}</h2>
          <ScheduleList events={child.events} />
        </section>
      ))}
    </div>
  );
}
