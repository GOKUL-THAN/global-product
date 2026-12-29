import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { isTeachingAdmin, ownCourseWhere } from '@/lib/teacherAccess';
import { Users } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Student Roster — Faculty Portal' };

export default async function TeacherStudentsPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const enrolments = await prisma.enrolment.findMany({
    // A teacher sees students of their own courses and batches, not everyone's contact details.
    where: isTeachingAdmin(user.role)
      ? {}
      : {
          OR: [
            { course: ownCourseWhere(user) },
            { user: { studentProfile: { batchStudents: { some: { status: 'ACTIVE', batch: { teacher: { userId: user.id } } } } } } },
          ],
        },
    include: {
      user: { select: { firstName: true, lastName: true, email: true, phone: true } },
      course: { select: { title: true } },
    },
    orderBy: { enrolledAt: 'desc' },
    take: 200,
  });

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Student Roster</h1>
        <p className="text-sm text-gray-500 mt-1">Active student enrolments and course completion progress.</p>
      </div>

      {enrolments.length === 0 ? (
        <div className="card p-10 text-center text-gray-500">
          <Users className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
          No enrolled students found yet.
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Student</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Course</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Progress</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {enrolments.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{e.user.firstName} {e.user.lastName}</p>
                    <p className="text-xs text-gray-400">{e.user.email}</p>
                  </td>
                  <td className="px-4 py-3 text-gray-700">{e.course.title}</td>
                  <td className="px-4 py-3 font-semibold text-brand-700">{Math.round(e.progress)}%</td>
                  <td className="px-4 py-3 text-xs">{e.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
