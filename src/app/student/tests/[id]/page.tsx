import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Clock, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { getExamConfig } from '@/lib/examConfig';
import { studentTestWhere } from '@/lib/testAccess';

export const dynamic = 'force-dynamic';

export default async function TestInstructionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const { id } = await params;
  const test = await prisma.test.findFirst({
    where: { AND: [{ id }, await studentTestWhere(user.id)] },
    include: {
      sections: { orderBy: { number: 'asc' } },
      _count: { select: { questions: true } },
    },
  });

  if (!test) redirect('/student/tests');

  const config = await getExamConfig(id);
  const attempts = await prisma.testAttempt.findMany({
    where: { testId: id, userId: user.id },
    select: { status: true },
  });
  const inProgress = attempts.some((a) => a.status === 'IN_PROGRESS');
  const now = new Date();
  const blocked = inProgress
    ? null
    : test._count.questions === 0
    ? 'Questions have not been added to this test yet.'
    : test.availableFrom && now < test.availableFrom
    ? 'This test is not open yet.'
    : test.availableUntil && now > test.availableUntil
    ? 'This test window has closed.'
    : attempts.length >= test.maxAttempts
    ? 'You have used all your attempts for this test.'
    : null;

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/student/tests" className="text-xs font-semibold text-brand-700 hover:underline">
        ← Back to Tests
      </Link>

      <div className="card p-6 sm:p-8 space-y-6">
        <div>
          <span className="badge-primary text-xs">{test.testType.replace(/_/g, ' ')}</span>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-gray-900 mt-3">{test.title}</h1>
          {test.description && <p className="text-sm text-gray-600 mt-2">{test.description}</p>}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <p className="text-xs text-gray-500">Questions</p>
            <p className="font-bold text-lg text-gray-900">{test._count.questions}</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <p className="text-xs text-gray-500">Duration</p>
            <p className="font-bold text-lg text-gray-900 flex items-center justify-center gap-1">
              <Clock className="w-4 h-4 text-brand-600" /> {test.durationMinutes}m
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <p className="text-xs text-gray-500">Total Marks</p>
            <p className="font-bold text-lg text-gray-900">{test.totalMarks}</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
            <p className="text-xs text-gray-500">Negative Marking</p>
            <p className="font-bold text-sm text-gray-900 mt-1">{test.negativeMarking ? 'Enabled' : 'None'}</p>
          </div>
        </div>

        <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2 text-xs text-amber-900">
          <p className="font-bold flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4" /> Examination Instructions
          </p>
          <ul className="space-y-1.5 ml-5 list-disc">
            <li>Responses are automatically saved to the server as you navigate or answer.</li>
            <li>You can mark any question for review and return to it via the Question Palette.</li>
            <li>The test auto-submits automatically when the countdown timer reaches 00:00.</li>
            <li>All scoring is calculated securely on the server after submission.</li>
            <li>
              The exam is monitored: leaving the exam screen {config.maxViolations} times {config.onLimit === 'SUBMIT' ? 'submits it automatically' : 'flags it for your teacher'}.
            </li>
            {config.instructions && <li className="whitespace-pre-line">{config.instructions}</li>}
          </ul>
        </div>

        {test.sections.length > 0 && (
          <div>
            <h2 className="font-semibold text-sm text-gray-900 mb-2">Sections</h2>
            <div className="space-y-2">
              {test.sections.map((s) => (
                <div key={s.id} className="p-3 rounded-xl bg-gray-50 border border-gray-100 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-brand-600" />
                  <span className="font-semibold">Section {s.number}: {s.title}</span>
                  {s.instructions && <span className="text-gray-500">— {s.instructions}</span>}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          {blocked ? (
            <p className="text-sm font-semibold text-amber-700 py-3">{blocked}</p>
          ) : (
            <Link href={`/student/tests/${test.id}/take`} className="btn-primary px-6 py-3 text-sm">
              {inProgress ? 'Resume Examination' : 'Begin Examination Now'} <ArrowRight className="w-4 h-4" />
            </Link>
          )}
          <Link href="/student/tests" className="btn-secondary px-5 py-3 text-sm">
            Cancel
          </Link>
        </div>
      </div>
    </div>
  );
}
