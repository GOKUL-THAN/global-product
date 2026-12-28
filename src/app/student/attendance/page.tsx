import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { formatDate } from '@/lib/dates';
import { Calendar } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Attendance — Student Portal' };

export default async function StudentAttendancePage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const profile = await prisma.studentProfile.findUnique({
    where: { userId: user.id },
    include: {
      attendances: {
        include: { batch: { select: { name: true } } },
        orderBy: { date: 'desc' },
        take: 100,
      },
    },
  });

  const records = profile?.attendances ?? [];
  const presentCount = records.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
  const pct = records.length > 0 ? Math.round((presentCount / records.length) * 100) : 0;

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-gray-900">Attendance History</h1>
          <p className="text-sm text-gray-500 mt-1">Online and offline classroom attendance tracked separately.</p>
        </div>
        <div className="card px-5 py-3 text-center">
          <p className="text-xs text-gray-500">Overall Attendance</p>
          <p className="text-xl font-bold text-brand-700">{records.length > 0 ? `${pct}%` : '—'}</p>
        </div>
      </div>

      {records.length === 0 ? (
        <div className="card p-10 text-center text-gray-500">
          <Calendar className="w-10 h-10 text-brand-600 mx-auto mb-3" />
          No attendance records logged yet.
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Session / Batch</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Mode</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {records.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 text-xs text-gray-700">{formatDate(r.date)}</td>
                  <td className="px-4 py-3 font-medium text-gray-900">{r.sessionName || r.batch?.name || 'Class Session'}</td>
                  <td className="px-4 py-3 text-xs text-gray-500">{r.mode}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                      r.status === 'PRESENT' ? 'bg-emerald-100 text-emerald-700' :
                      r.status === 'ABSENT' ? 'bg-red-100 text-red-700' :
                      'bg-amber-100 text-amber-800'
                    }`}>
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
