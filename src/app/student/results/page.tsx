import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { formatDate } from '@/lib/dates';
import { BarChart3, ArrowRight } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Test Results — Student Portal' };

export default async function StudentResultsPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const attempts = await prisma.testAttempt.findMany({
    where: { userId: user.id, status: { in: ['SUBMITTED', 'GRADED'] } },
    include: {
      test: { select: { title: true, testType: true } },
    },
    orderBy: { submittedAt: 'desc' },
  });

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Test Results &amp; Analytics</h1>
        <p className="text-sm text-gray-500 mt-1">Review your scores and detailed question-level solutions.</p>
      </div>

      {attempts.length === 0 ? (
        <div className="card p-10 text-center">
          <BarChart3 className="w-10 h-10 text-brand-600 mx-auto mb-3" />
          <p className="font-semibold text-gray-900">No completed tests yet</p>
          <Link href="/student/tests" className="btn-primary mt-4 text-xs px-5 py-2">
            Take a Test
          </Link>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Test</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Score</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Accuracy</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Date</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {attempts.map((a) => (
                  <tr key={a.id} className="hover:bg-gray-50/50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-gray-900">{a.test.title}</p>
                      <p className="text-xs text-gray-400">{a.test.testType.replace(/_/g, ' ')}</p>
                    </td>
                    <td className="px-4 py-3 font-semibold text-gray-900">
                      {a.scored ?? 0} / {a.totalMarks ?? 0}
                    </td>
                    <td className="px-4 py-3">
                      <span className="badge-primary text-xs">{a.percentage ?? 0}%</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      {a.submittedAt ? formatDate(a.submittedAt) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/student/results/${a.id}`} className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline">
                        View Solutions <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
