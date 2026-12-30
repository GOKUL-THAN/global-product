import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { isAttemptExpired } from '@/lib/testAccess';
import { gradeAttempt } from '@/lib/gradeAttempt';
import { getExamConfig } from '@/lib/examConfig';
import { recordAudit } from '@/lib/audit';
import { countViolations, isCurrentSession } from '@/lib/examIntegrity';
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
      select: { userId: true, status: true, startedAt: true, testId: true, test: { select: { durationMinutes: true } } },
    });

    if (!attempt) {
      return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });
    }
    if (attempt.userId !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (attempt.status !== 'IN_PROGRESS') {
      return NextResponse.json({ attemptId, alreadySubmitted: true });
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
    const [violations, config] = await Promise.all([countViolations(attemptId), getExamConfig(attempt.testId)]);
    const locked = config.onLimit === 'SUBMIT' && violations >= config.maxViolations;
    const expired = isAttemptExpired(attempt.startedAt, attempt.test.durationMinutes);
    const sent = Array.from(new Map((parsed.data.responses ?? []).map((r) => [r.questionNum, r])).values());
    if (!expired && !locked && sent.length) {
      await prisma.$transaction([
        prisma.attemptResponse.deleteMany({ where: { attemptId, questionNum: { in: sent.map((r) => r.questionNum) } } }),
        prisma.attemptResponse.createMany({
          data: sent.map((r) => ({ attemptId, questionNum: r.questionNum, answer: r.answer ?? null, selectedIds: r.selectedIds, flagged: r.flagged, timeSec: r.timeSec ?? 0 })),
        }),
      ]);
    }

    const graded = await gradeAttempt(attemptId);
    if (!graded) return NextResponse.json({ attemptId, alreadySubmitted: true });

    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'SUBMIT_EXAM', entity: 'TestAttempt', entityId: attemptId,
      next: { scored: graded.summary.scored, totalMarks: graded.summary.totalMarks, percentage: graded.summary.percentage },
      metadata: { test: graded.title, violations },
    });

    return NextResponse.json({ attemptId, attempt: graded.attempt, summary: graded.summary });
  } catch (error) {
    console.error('Submit attempt error:', error);
    return NextResponse.json({ error: 'Failed to submit test' }, { status: 500 });
  }
}
