import { getCurrentUser } from '@/lib/auth';
import { childName, getParentLinkedChildren } from '@/lib/parentData';
import NoChildren from '../NoChildren';
import { formatDate } from '@/lib/dates';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Attendance — Parent Portal' };

export default async function ParentAttendancePage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const links = await getParentLinkedChildren(user.id, {
    user: childName,
    attendances: { orderBy: { date: 'desc' }, take: 50 },
  });

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Child Attendance Report</h1>
        <p className="text-sm text-gray-500 mt-1">View daily online and offline class attendance.</p>
      </div>

      {links.length === 0 && <NoChildren />}

      {links.map((l) => (
        <div key={l.id} className="card p-6 space-y-3">
          <h2 className="font-display font-bold text-lg text-gray-900">
            {l.student.user.firstName} {l.student.user.lastName}
          </h2>
          {l.student.attendances.length === 0 ? (
            <p className="text-xs text-gray-500">No attendance records recorded yet.</p>
          ) : (
            <div className="divide-y divide-gray-100 text-xs">
              {l.student.attendances.map((a) => (
                <div key={a.id} className="py-2 flex justify-between items-center">
                  <span>{formatDate(a.date)} · {a.sessionName || 'Class'} ({a.mode})</span>
                  <span className="font-bold">{a.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
