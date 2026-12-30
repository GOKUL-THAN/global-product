import type { Prisma } from '@prisma/client';
import prisma from './db';
import { createNotification } from './notifications';
import { canViewSolutions, isAttemptExpired } from './testAccess';

const withPaper = { responses: true, test: { include: { questions: { orderBy: { number: 'asc' as const }, include: { question: { include: { options: true } } } } } } } satisfies Prisma.TestAttemptInclude;

/**
 * Marks an attempt and closes it. Uses a handful of statements whatever the paper's length, so a
 * 300-question exam finishes in time. Returns null if the attempt was already closed.
 */
export async function gradeAttempt(attemptId: string) {
  const attempt = await prisma.testAttempt.findUnique({ where: { id: attemptId }, include: withPaper });
  if (!attempt || attempt.status !== 'IN_PROGRESS') return null;

  const responses = new Map(attempt.responses.map((r) => [r.questionNum, r]));
  let totalMarks = 0;
  let scored = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  const wrongQuestionIds: string[] = [];
  // Responses that earn the same result are written together.
  const results = new Map<string, { isCorrect: boolean; marksAwarded: number; ids: string[] }>();

  for (const tq of attempt.test.questions) {
    const q = tq.question;
    const qMarks = tq.marks ?? q.marks;
    const qNeg = attempt.test.negativeMarking ? (tq.negMarks ?? q.negativeMarks) : 0;
    totalMarks += qMarks;

    const response = responses.get(tq.number);
    const selected = response?.selectedIds ?? [];
    const typed = response?.answer?.trim() ?? '';
    if (!response || (!selected.length && !typed)) {
      skippedCount += 1;
      continue;
    }

    const right = q.options.filter((o) => o.isCorrect);
    let isCorrect: boolean;
    if (q.type === 'NUMERICAL' || q.type === 'INTEGER' || q.type === 'SHORT_ANSWER') {
      isCorrect = right.some((o) => o.text.trim().toLowerCase() === typed.toLowerCase());
    } else if (q.type === 'MULTI_MCQ') {
      const ids = new Set(right.map((o) => o.id));
      const picked = new Set(selected);
      isCorrect = ids.size > 0 && picked.size === ids.size && Array.from(ids).every((id) => picked.has(id));
    } else {
      isCorrect = selected.length === 1 && right.some((o) => o.id === selected[0]);
    }

    const marksAwarded = isCorrect ? qMarks : -qNeg;
    scored += marksAwarded;
    if (isCorrect) correctCount += 1;
    else {
      wrongCount += 1;
      wrongQuestionIds.push(q.id);
    }
    const key = `${isCorrect}:${marksAwarded}`;
    if (!results.has(key)) results.set(key, { isCorrect, marksAwarded, ids: [] });
    results.get(key)!.ids.push(response.id);
  }

  const finalTotal = totalMarks > 0 ? totalMarks : (attempt.totalMarks ?? 100);
  const percentage = finalTotal > 0 ? Math.max(0, Math.round((scored / finalTotal) * 1000) / 10) : 0;
  // Measured on the server: the browser's figure could be anything.
  const elapsed = Math.min(attempt.test.durationMinutes * 60, Math.max(1, Math.round((Date.now() - attempt.startedAt.getTime()) / 1000)));

  // Only the first of two simultaneous submissions closes the attempt.
  const closed = await prisma.testAttempt.updateMany({
    where: { id: attemptId, status: 'IN_PROGRESS' },
    data: { status: 'GRADED', submittedAt: new Date(), timeSpentSec: elapsed, totalMarks: finalTotal, scored: Math.round(scored * 100) / 100, percentage },
  });
  if (!closed.count) return null;

  await prisma.$transaction(
    Array.from(results.values()).map((r) => prisma.attemptResponse.updateMany({ where: { id: { in: r.ids } }, data: { isCorrect: r.isCorrect, marksAwarded: r.marksAwarded } })),
  );

  // The notebook shows correct answers, so wait when the test does not release them on submit.
  if (wrongQuestionIds.length && canViewSolutions(attempt.test)) {
    await prisma.errorNotebookEntry.createMany({ data: wrongQuestionIds.map((questionId) => ({ userId: attempt.userId, questionId, attemptId })), skipDuplicates: true });
    await prisma.errorNotebookEntry.updateMany({ where: { userId: attempt.userId, questionId: { in: wrongQuestionIds } }, data: { attemptId, resolved: false } });
  }

  await createNotification({
    userId: attempt.userId,
    title: `Result Ready: ${attempt.test.title}`,
    message: `You scored ${Math.round(scored * 100) / 100}/${finalTotal} (${percentage}%). Correct: ${correctCount}, Incorrect: ${wrongCount}.`,
    type: 'TEST',
    category: 'ACADEMIC',
    link: `/student/results/${attemptId}`,
  });

  const graded = await prisma.testAttempt.findUniqueOrThrow({ where: { id: attemptId }, include: { responses: { orderBy: { questionNum: 'asc' } } } });
  return { attempt: graded, title: attempt.test.title, summary: { totalMarks: finalTotal, scored: graded.scored, percentage, correctCount, wrongCount, skippedCount } };
}

/** Closes attempts whose time ran out while the student's screen was shut. */
export async function finalizeExpired(where: Prisma.TestAttemptWhereInput): Promise<number> {
  const open = await prisma.testAttempt.findMany({
    where: { AND: [where, { status: 'IN_PROGRESS' }] },
    select: { id: true, startedAt: true, test: { select: { durationMinutes: true } } },
    take: 500,
  });
  const late = open.filter((a) => isAttemptExpired(a.startedAt, a.test.durationMinutes)).slice(0, 25);
  for (const a of late) await gradeAttempt(a.id);
  return late.length;
}
