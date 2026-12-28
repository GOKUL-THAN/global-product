import QuestionAttachment from '@/components/exam/QuestionAttachment';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CheckCircle2, XCircle, MinusCircle } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { canViewSolutions } from '@/lib/testAccess';

export const dynamic = 'force-dynamic';

export default async function AttemptResultDetailPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const { attemptId } = await params;

  const attempt = await prisma.testAttempt.findUnique({
    where: { id: attemptId },
    include: {
      responses: { orderBy: { questionNum: 'asc' } },
      test: {
        include: {
          questions: {
            orderBy: { number: 'asc' },
            include: {
              question: {
                include: {
                  subject: { select: { name: true } },
                  chapter: { select: { name: true } },
                  options: { orderBy: { sortOrder: 'asc' } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!attempt || attempt.userId !== user.id) {
    redirect('/student/results');
  }

  // A running attempt must never show the answer key.
  if (attempt.status === 'IN_PROGRESS') {
    redirect(`/student/tests/${attempt.testId}/take`);
  }
  const showSolutions = canViewSolutions(attempt.test);

  const respMap = new Map(attempt.responses.map((r) => [r.questionNum, r]));
  const correctCount = attempt.responses.filter((r) => r.isCorrect === true).length;
  const wrongCount = attempt.responses.filter((r) => r.isCorrect === false).length;

  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/student/results" className="text-xs font-semibold text-brand-700 hover:underline">
        ← Back to Results
      </Link>

      <div className="card p-6 sm:p-8">
        <p className="text-xs font-bold uppercase text-brand-700">Examination Result</p>
        <h1 className="text-2xl font-display font-bold text-gray-900 mt-1">{attempt.test.title}</h1>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
          <div className="p-4 rounded-xl bg-brand-50 border border-brand-100">
            <p className="text-xs text-brand-700">Score</p>
            <p className="text-2xl font-bold text-brand-900">{attempt.scored ?? 0} / {attempt.totalMarks ?? 0}</p>
          </div>
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-100">
            <p className="text-xs text-emerald-700">Percentage</p>
            <p className="text-2xl font-bold text-emerald-900">{attempt.percentage ?? 0}%</p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-xs text-slate-600">Correct / Wrong</p>
            <p className="text-2xl font-bold text-slate-900">{correctCount} / {wrongCount}</p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-xs text-slate-600">Time Spent</p>
            <p className="text-2xl font-bold text-slate-900">{Math.round((attempt.timeSpentSec ?? 0) / 60)}m</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-lg font-display font-bold text-gray-900">Detailed Answer Review</h2>
        {!showSolutions && (
          <div className="card p-5 text-sm text-gray-600">
            {attempt.test.showResults === 'AFTER_DEADLINE'
              ? 'Solutions will appear here after the test window closes.'
              : 'Your faculty will release the solutions for this test.'}
          </div>
        )}
        {showSolutions && attempt.test.questions.map((tq) => {
          const resp = respMap.get(tq.number);
          const isCorrect = resp?.isCorrect === true;
          const isWrong = resp?.isCorrect === false;

          return (
            <div key={tq.id} className="card p-5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-gray-700">
                  Q{tq.number} · {tq.question.subject?.name || 'Subject'}
                  {tq.question.chapter ? ` (${tq.question.chapter.name})` : ''}
                </span>
                <span className={`inline-flex items-center gap-1 font-bold ${
                  isCorrect ? 'text-emerald-700' : isWrong ? 'text-red-700' : 'text-gray-500'
                }`}>
                  {isCorrect ? <CheckCircle2 className="w-4 h-4" /> : isWrong ? <XCircle className="w-4 h-4" /> : <MinusCircle className="w-4 h-4" />}
                  {isCorrect ? `Correct (+${resp?.marksAwarded ?? tq.question.marks})` : isWrong ? `Incorrect (${resp?.marksAwarded ?? 0})` : 'Unattempted'}
                </span>
              </div>

              <p className="text-sm font-medium text-gray-900 whitespace-pre-line">{tq.question.text}</p>
              {tq.question.diagramUrl && <QuestionAttachment url={tq.question.diagramUrl} />}

              {['NUMERICAL', 'INTEGER', 'SHORT_ANSWER'].includes(tq.question.type) && (
                <p className="text-xs text-gray-700">
                  <strong>Your answer:</strong> {resp?.answer || '—'}
                </p>
              )}

              <div className="space-y-1.5">
                {tq.question.options.map((opt) => {
                  const wasSelected = resp?.selectedIds.includes(opt.id);
                  return (
                    <div
                      key={opt.id}
                      className={`px-3.5 py-2 rounded-lg text-xs border ${
                        opt.isCorrect
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                          : wasSelected
                          ? 'bg-red-50 border-red-400 text-red-900'
                          : 'bg-gray-50 border-gray-100 text-gray-600'
                      }`}
                    >
                      {opt.text}
                      {opt.isCorrect && ' ✓ (Correct Answer)'}
                      {wasSelected && !opt.isCorrect && ' ✗ (Your Selection)'}
                    </div>
                  );
                })}
              </div>

              {tq.question.explanation && (
                <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3 text-xs text-slate-700">
                  <strong>Explanation:</strong> {tq.question.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
