import { blockedAssignmentIds } from '@/lib/studentAccess';
import { getCurrentUser } from '@/lib/auth';
import { getParentLinkedChildren } from '@/lib/parentData';
import NoChildren from '../NoChildren';
import prisma from '@/lib/db';
import { formatDate } from '@/lib/dates';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Assignments — Parent Portal' };

export default async function ParentAssignmentsPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const links = await getParentLinkedChildren(user.id, {
    user: {
      select: {
        firstName: true, lastName: true,
        enrolments: { select: { courseId: true } },
        assignments: {
          include: { assignment: { select: { title: true, totalMarks: true } } },
          orderBy: { submittedAt: 'desc' },
          take: 20,
        },
      },
    },
  });

  // Homework set for each child's courses that has not been handed in.
  const pending = await Promise.all(
    links.map(async (l) =>
      prisma.assignment.findMany({
        where: {
          isPublished: true,
          id: { notIn: await blockedAssignmentIds(l.student.userId) },
          OR: [{ courseId: null }, { courseId: { in: l.student.user.enrolments.map((e) => e.courseId) } }],
          submissions: { none: { userId: l.student.userId } },
        },
        select: { id: true, title: true, dueDate: true },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
        take: 20,
      }),
    ),
  );

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Child Assignment Submissions</h1>
        <p className="text-sm text-gray-500 mt-1">Track submitted homework, marks, and teacher feedback.</p>
      </div>

      {links.length === 0 && <NoChildren />}

      {links.map((l, index) => (
        <div key={l.id} className="card p-6 space-y-3">
          <h2 className="font-display font-bold text-lg text-gray-900">
            {l.student.user.firstName} {l.student.user.lastName}
          </h2>
          {pending[index].length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
              <p className="font-bold text-amber-900">Not handed in yet</p>
              <ul className="mt-1 divide-y divide-amber-100">
                {pending[index].map((a) => {
                  const overdue = Boolean(a.dueDate && a.dueDate < new Date());
                  return (
                    <li key={a.id} className="flex justify-between gap-3 py-1.5">
                      <span className="text-gray-900">{a.title}</span>
                      <span className={overdue ? 'shrink-0 font-bold text-red-700' : 'shrink-0 text-gray-600'}>
                        {a.dueDate ? `${overdue ? 'Overdue' : 'Due'} ${formatDate(a.dueDate)}` : 'No due date'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {l.student.user.assignments.length === 0 ? (
            <p className="text-xs text-gray-500">No assignment submissions recorded yet.</p>
          ) : (
            <div className="divide-y divide-gray-100 text-xs">
              {l.student.user.assignments.map((sub) => (
                <div key={sub.id} className="py-2.5 flex justify-between items-center">
                  <div>
                    <p className="font-semibold text-gray-900">{sub.assignment.title}</p>
                    {sub.feedback && <p className="text-gray-500">Feedback: {sub.feedback}</p>}
                  </div>
                  <span className="font-bold text-brand-700">
                    {sub.marks !== null ? `${sub.marks}/${sub.assignment.totalMarks ?? 100}` : sub.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
