import { getCurrentUser } from '@/lib/auth';
import { getParentLinkedChildren } from '@/lib/parentData';
import NoChildren from '../NoChildren';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Test Results — Parent Portal' };

export default async function ParentTestResultsPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const links = await getParentLinkedChildren(user.id, {
    user: {
      select: {
        firstName: true, lastName: true,
        testAttempts: {
          where: { status: { in: ['SUBMITTED', 'GRADED'] } },
          include: { test: { select: { title: true, testType: true } } },
          orderBy: { submittedAt: 'desc' },
          take: 20,
        },
      },
    },
  });

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Test &amp; Exam Results</h1>
        <p className="text-sm text-gray-500 mt-1">View your children&apos;s mock test scores and diagnostic summaries.</p>
      </div>

      {links.length === 0 && <NoChildren />}

      {links.map((l) => (
        <div key={l.id} className="card p-6 space-y-3">
          <h2 className="font-display font-bold text-lg text-gray-900">
            {l.student.user.firstName} {l.student.user.lastName}
          </h2>
          {l.student.user.testAttempts.length === 0 ? (
            <p className="text-xs text-gray-500">No completed tests yet.</p>
          ) : (
            <div className="divide-y divide-gray-100 text-xs">
              {l.student.user.testAttempts.map((a) => (
                <div key={a.id} className="py-2.5 flex justify-between items-center">
                  <div>
                    <p className="font-semibold text-gray-900">{a.test.title}</p>
                    <p className="text-gray-400">{a.test.testType.replace(/_/g, ' ')}</p>
                  </div>
                  <span className="font-bold text-emerald-700">
                    {a.scored ?? 0}/{a.totalMarks ?? 0} ({a.percentage ?? 0}%)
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
