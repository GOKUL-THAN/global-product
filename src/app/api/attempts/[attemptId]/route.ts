import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { canViewSolutions, isAttemptExpired } from '@/lib/testAccess';
import { countViolations, isCurrentSession } from '@/lib/examIntegrity';
import { readBody } from '@/lib/apiAuth';
import { getExamConfig } from '@/lib/examConfig';

export const dynamic = 'force-dynamic';

const saveResponseSchema = z.object({
  questionNum: z.number().int().min(1),
  answer: z.string().max(5000).optional().nullable(),
  selectedIds: z.array(z.string()).optional().default([]),
  flagged: z.boolean().optional().default(false),
  timeSec: z.number().int().min(0).optional(),
});

// GET /api/attempts/[attemptId] — Fetch attempt details (with solutions only after submission if allowed)
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ attemptId: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { attemptId } = await params;

    const attempt = await prisma.testAttempt.findUnique({
      where: { id: attemptId },
      include: {
        responses: { orderBy: { questionNum: 'asc' } },
        test: {
          include: {
            sections: { orderBy: { number: 'asc' } },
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

    if (!attempt) {
      return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });
    }

    const isPrivileged = ['TEACHER', 'MENTOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN'].includes(user.role);
    let isAuthorizedParent = false;
    if (user.role === 'PARENT') {
      const link = await prisma.parentStudent.findFirst({
        where: {
          parent: { userId: user.id },
          student: { userId: attempt.userId },
          verified: true,
        },
      });
      isAuthorizedParent = Boolean(link);
    }

    if (attempt.userId !== user.id && !isPrivileged && !isAuthorizedParent) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const canViewAnswers =
      isPrivileged ||
      (attempt.status !== 'IN_PROGRESS' && canViewSolutions(attempt.test));

    const sanitizedQuestions = attempt.test.questions.map((tq) => ({
      ...tq,
      question: {
        id: tq.question.id,
        text: tq.question.text,
        type: tq.question.type,
        difficulty: tq.question.difficulty,
        marks: tq.marks ?? tq.question.marks,
        negativeMarks: tq.negMarks ?? tq.question.negativeMarks,
        diagramUrl: tq.question.diagramUrl,
        hint: tq.question.hint,
        subject: tq.question.subject,
        chapter: tq.question.chapter,
        ...(canViewAnswers ? { explanation: tq.question.explanation } : {}),
        options: tq.question.options.map((opt) => ({
          id: opt.id,
          text: opt.text,
          sortOrder: opt.sortOrder,
          ...(canViewAnswers ? { isCorrect: opt.isCorrect } : {}),
        })),
      },
    }));

    return NextResponse.json({
      attempt: {
        ...attempt,
        test: {
          ...attempt.test,
          questions: sanitizedQuestions,
        },
      },
      canViewAnswers,
    });
  } catch (error) {
    console.error('Get attempt error:', error);
    return NextResponse.json({ error: 'Failed to load attempt' }, { status: 500 });
  }
}

// PATCH /api/attempts/[attemptId] — Auto-save single question response
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ attemptId: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { attemptId } = await params;
    const attempt = await prisma.testAttempt.findUnique({
      where: { id: attemptId },
      select: { id: true, userId: true, status: true, startedAt: true, testId: true, test: { select: { durationMinutes: true } } },
    });

    if (!attempt) {
      return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });
    }
    if (attempt.userId !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (attempt.status !== 'IN_PROGRESS') {
      return NextResponse.json({ error: 'Attempt is already submitted' }, { status: 400 });
    }

    if (isAttemptExpired(attempt.startedAt, attempt.test.durationMinutes)) {
      return NextResponse.json({ error: 'Time is up for this test.' }, { status: 400 });
    }

    if (!(await isCurrentSession(attemptId, request.headers.get('x-exam-session')))) {
      return NextResponse.json({ error: 'This test is open on another screen.' }, { status: 409 });
    }
    const config = await getExamConfig(attempt.testId);
    if (config.onLimit === 'SUBMIT' && (await countViolations(attemptId)) >= config.maxViolations) {
      return NextResponse.json({ error: 'Answers are locked after too many rule violations.' }, { status: 403 });
    }

    const body = await readBody(request);
    const parsed = saveResponseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { questionNum, answer, selectedIds, flagged, timeSec } = parsed.data;

    const saved = await prisma.attemptResponse.upsert({
      where: {
        attemptId_questionNum: { attemptId, questionNum },
      },
      create: {
        attemptId,
        questionNum,
        answer: answer ?? null,
        selectedIds,
        flagged,
        timeSec: timeSec ?? 0,
      },
      update: {
        answer: answer ?? null,
        selectedIds,
        flagged,
        ...(timeSec !== undefined ? { timeSec } : {}),
      },
    });

    return NextResponse.json({ response: saved });
  } catch (error) {
    console.error('Save attempt response error:', error);
    return NextResponse.json({ error: 'Failed to save response' }, { status: 500 });
  }
}
