import Link from 'next/link';
import { ClipboardCheck, Clock, ArrowRight, CheckCircle2 } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { finalizeExpired } from '@/lib/gradeAttempt';
import { studentTestWhere } from '@/lib/testAccess';
import { formatDateTime } from '@/lib/dates';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tests & Mock Exams — Student Portal' };

export default async function StudentTestsPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  await finalizeExpired({ userId: user.id });

  const [tests, attempts] = await Promise.all([
    prisma.test.findMany({
      where: await studentTestWhere(user.id),
      include: {
        course: { select: { title: true } },
        _count: { select: { questions: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.testAttempt.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const attemptsByTest = new Map<string, typeof attempts>();
  for (const a of attempts) {
    const arr = attemptsByTest.get(a.testId) ?? [];
    arr.push(a);
    attemptsByTest.set(a.testId, arr);
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-gray-900">Tests &amp; Mock Examinations</h1>
          <p className="text-sm text-gray-500 mt-1">Timed assessments with section navigation, auto-save, and detailed answer review.</p>
        </div>
        <Link href="/student/results" className="btn-secondary text-xs px-4 py-2">
          View All Results
        </Link>
      </div>

      {tests.length === 0 ? (
        <div className="card p-10 text-center text-gray-600">
          <ClipboardCheck className="w-10 h-10 text-brand-600 mx-auto mb-3" />
          <p className="font-semibold text-gray-900">No published tests available yet.</p>
          <p className="text-xs text-gray-500 mt-1">Try Chapter Drills in the Question Bank or the Diagnostic Test.</p>
          <Link href="/student/practice" className="btn-primary mt-4 text-xs px-5 py-2">
            Open Question Bank
          </Link>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {tests.map((t) => {
            const myAttempts = attemptsByTest.get(t.id) ?? [];
            const inProgress = myAttempts.find((a) => a.status === 'IN_PROGRESS');
            const latestCompleted = myAttempts.find((a) => a.status !== 'IN_PROGRESS');

            const now = new Date();
            const notOpenYet = t.availableFrom && now < t.availableFrom;
            const closed = t.availableUntil && now > t.availableUntil;

            return (
              <div key={t.id} className="card p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="badge-primary text-[11px]">{t.testType.replace(/_/g, ' ')}</span>
                    <span className="text-xs text-gray-500 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {t.durationMinutes} min
                    </span>
                  </div>
                  <h2 className="font-display font-bold text-gray-900 text-lg">{t.title}</h2>
                  {t.description && <p className="text-xs text-gray-500 mt-1">{t.description}</p>}
                  <div className="flex flex-wrap gap-3 text-xs text-gray-600 mt-4">
                    <span>{t._count.questions} questions</span>
                    <span>· {t.totalMarks} marks</span>
                    <span>· {t.negativeMarking ? 'Negative marking ON' : 'No negative marking'}</span>
                    <span>· {myAttempts.length}/{t.maxAttempts} attempts</span>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  {inProgress ? (
                    <Link href={`/student/tests/${t.id}/take`} className="btn-primary text-xs px-4 py-2">
                      Resume Test <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : notOpenYet ? (
                    <span className="text-xs font-semibold text-amber-700">Opens {formatDateTime(t.availableFrom!)}</span>
                  ) : closed ? (
                    <span className="text-xs font-semibold text-gray-400">Test window closed</span>
                  ) : t._count.questions === 0 ? (
                    <span className="text-xs font-semibold text-gray-400">Questions coming soon</span>
                  ) : myAttempts.length < t.maxAttempts ? (
                    <Link href={`/student/tests/${t.id}`} className="btn-primary text-xs px-4 py-2">
                      Start Test <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : (
                    <span className="text-xs font-semibold text-gray-400">Max attempts reached</span>
                  )}

                  {latestCompleted && (
                    <Link
                      href={`/student/results/${latestCompleted.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Last Score: {latestCompleted.scored}/{latestCompleted.totalMarks} ({latestCompleted.percentage}%)
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
