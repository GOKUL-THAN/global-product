import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getSchedule } from '@/lib/schedule';
import ScheduleList from '@/components/schedule/ScheduleList';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Schedule — Faculty Portal' };

export default async function SchedulePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">My Schedule</h1>
        <p className="mt-1 text-sm text-gray-500">Classes, deadlines and holidays for the next two weeks.</p>
      </div>
      <ScheduleList events={await getSchedule({ role: 'teacher', userId: user.id })} />
    </div>
  );
}
