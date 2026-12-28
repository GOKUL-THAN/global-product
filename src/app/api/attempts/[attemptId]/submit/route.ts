import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import { canViewSolutions, isAttemptExpired } from '@/lib/testAccess';
import { recordAudit } from '@/lib/audit';
import { countViolations, isCurrentSession, MAX_VIOLATIONS } from '@/lib/examIntegrity';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const submitSchema = z.object({
  timeSpentSec: z.number().int().min(0).optional(),
  responses: z
    .array(
      z.object({
        questionNum: z.number().int().min(1),
        answer: z.string().max(5000).optional().nullable(),
        selectedIds: z.array(z.string()).optional().default([]),
        flagged: z.boolean().optional().default(false),
        timeSec: z.number().int().min(0).optional(),
      })
    )
    .optional(),
});

// POST /api/attempts/[attemptId]/submit — Secure server-side grading & submission
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ attemptId: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { attemptId } = await params;

    const attempt = await prisma.testAttempt.findUnique({
      where: { id: attemptId },
      include: {
        responses: true,
        test: {
          include: {
            questions: {
              orderBy: { number: 'asc' },
              include: {
                question: {
                  include: {
                    options: { orderBy: { sortOrder: 'asc' } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!attempt) {
      return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });
    }
    if (attempt.userId !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (attempt.status !== 'IN_PROGRESS') {
      return NextResponse.json({ attempt, alreadySubmitted: true });
    }

    const body = await readBody(request);
    const parsed = submitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid submission payload' }, { status: 400 });
    }

    if (!(await isCurrentSession(attemptId, request.headers.get('x-exam-session')))) {
      return NextResponse.json({ error: 'This test is open on another screen. Submit it there, or reload this page.' }, { status: 409 });
    }

    // Merge any final unsaved responses from submit payload. After time is up, or once locked for
    // violations, only auto-saved answers count.
    const violations = await countViolations(attemptId);
    const expired = isAttemptExpired(attempt.startedAt, attempt.test.durationMinutes);
    if (!expired && violations < MAX_VIOLATIONS && parsed.data.responses && parsed.data.responses.length > 0) {
      for (const r of parsed.data.responses) {
        await prisma.attemptResponse.upsert({
          where: { attemptId_questionNum: { attemptId, questionNum: r.questionNum } },
          create: {
            attemptId,
            questionNum: r.questionNum,
            answer: r.answer ?? null,
            selectedIds: r.selectedIds,
            flagged: r.flagged,
            timeSec: r.timeSec ?? 0,
          },
          update: {
            answer: r.answer ?? null,
            selectedIds: r.selectedIds,
            flagged: r.flagged,
            ...(r.timeSec !== undefined ? { timeSec: r.timeSec } : {}),
          },
        });
      }
    }

    const latestResponses = await prisma.attemptResponse.findMany({
      where: { attemptId },
    });
    const responseMap = new Map(latestResponses.map((r) => [r.questionNum, r]));

    let totalMarks = 0;
    let scored = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let skippedCount = 0;
    const wrongQuestionIds: string[] = [];

    for (const tq of attempt.test.questions) {
      const q = tq.question;
      const qMarks = tq.marks ?? q.marks;
      const qNeg = attempt.test.negativeMarking ? (tq.negMarks ?? q.negativeMarks) : 0;
      totalMarks += qMarks;

      const resp = responseMap.get(tq.number);
      const selected = resp?.selectedIds ?? [];
      const textAnswer = resp?.answer?.trim() ?? '';

      const isAttempted = selected.length > 0 || textAnswer.length > 0;
      if (!isAttempted) {
        skippedCount += 1;
        continue;
      }

      let isCorrect = false;
      const correctOpts = q.options.filter((o) => o.isCorrect);

      if (q.type === 'NUMERICAL' || q.type === 'INTEGER' || q.type === 'SHORT_ANSWER') {
        const accepted = correctOpts.map((o) => o.text.trim().toLowerCase());
        if (accepted.length > 0 && accepted.includes(textAnswer.toLowerCase())) {
          isCorrect = true;
        }
      } else if (q.type === 'MULTI_MCQ') {
        const correctIds = new Set(correctOpts.map((o) => o.id));
        const selectedSet = new Set(selected);
        isCorrect =
          correctIds.size > 0 &&
          selectedSet.size === correctIds.size &&
          Array.from(correctIds).every((id) => selectedSet.has(id));
      } else {
        const correctIds = new Set(correctOpts.map((o) => o.id));
        isCorrect = selected.length === 1 && correctIds.has(selected[0]);
      }

      const marksAwarded = isCorrect ? qMarks : -qNeg;
      scored += marksAwarded;
      if (isCorrect) {
        correctCount += 1;
      } else {
        wrongCount += 1;
        wrongQuestionIds.push(q.id);
      }

      if (resp) {
        await prisma.attemptResponse.update({
          where: { id: resp.id },
          data: { isCorrect, marksAwarded },
        });
      }
    }

    const finalTotalMarks = totalMarks > 0 ? totalMarks : (attempt.totalMarks ?? 100);
    const percentage =
      finalTotalMarks > 0 ? Math.max(0, Math.round((scored / finalTotalMarks) * 1000) / 10) : 0;

    // Measured on the server: the browser's figure could be anything.
    const elapsedSec = Math.min(
      attempt.test.durationMinutes * 60,
      Math.max(1, Math.round((Date.now() - attempt.startedAt.getTime()) / 1000))
    );

    const gradedAttempt = await prisma.testAttempt.update({
      where: { id: attemptId },
      data: {
        submittedAt: new Date(),
        timeSpentSec: elapsedSec,
        totalMarks: finalTotalMarks,
        scored: Math.round(scored * 100) / 100,
        percentage,
        status: 'GRADED',
      },
      include: { responses: { orderBy: { questionNum: 'asc' } } },
    });

    // Auto-record wrong questions into student's Error Notebook
    // The notebook shows correct answers, so wait when the test does not release them on submit.
    for (const qId of canViewSolutions(attempt.test) ? wrongQuestionIds : []) {
      await prisma.errorNotebookEntry
        .upsert({
          where: { userId_questionId: { userId: user.id, questionId: qId } },
          create: {
            userId: user.id,
            questionId: qId,
            attemptId,
            resolved: false,
          },
          update: {
            attemptId,
            resolved: false,
          },
        })
        .catch(() => {});
    }

    await createNotification({
      userId: user.id,
      title: `Result Ready: ${attempt.test.title}`,
      message: `You scored ${gradedAttempt.scored}/${finalTotalMarks} (${percentage}%). Correct: ${correctCount}, Incorrect: ${wrongCount}.`,
      type: 'TEST',
      category: 'ACADEMIC',
      link: `/student/results/${attemptId}`,
    });

    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'SUBMIT_EXAM', entity: 'TestAttempt', entityId: attemptId,
      next: { scored: gradedAttempt.scored, totalMarks: finalTotalMarks, percentage },
      metadata: { test: attempt.test.title, violations },
    });

    return NextResponse.json({
      attemptId: gradedAttempt.id,
      attempt: gradedAttempt,
      summary: {
        totalMarks: finalTotalMarks,
        scored: gradedAttempt.scored,
        percentage,
        correctCount,
        wrongCount,
        skippedCount,
      },
    });
  } catch (error) {
    console.error('Submit attempt error:', error);
    return NextResponse.json({ error: 'Failed to submit test' }, { status: 500 });
  }
}
