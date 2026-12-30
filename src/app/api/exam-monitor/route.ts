import { NextRequest, NextResponse } from 'next/server';
import type { User } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import prisma from '@/lib/db';
import { finalizeExpired, gradeAttempt } from '@/lib/gradeAttempt';
import { manageableTestWhere, ownStudentWhere } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

const staff = () => requireAuth(['TEACHER', 'MENTOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);
/** Attempts at exams this person manages, by their own students. */
const mine = (user: User) => ({ test: manageableTestWhere(user), user: { studentProfile: ownStudentWhere(user) } });
const name = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;

export async function GET() {
  try {
    const user = await staff();
    await finalizeExpired(mine(user));

    const live = await prisma.testAttempt.findMany({
      where: { ...mine(user), status: 'IN_PROGRESS' },
      select: { id: true, startedAt: true, user: { select: { firstName: true, lastName: true } }, test: { select: { id: true, title: true, durationMinutes: true, _count: { select: { questions: true } } } } },
      orderBy: { startedAt: 'desc' }, take: 500,
    });
    const liveIds = live.map((a) => a.id);
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [answered, counts, recent] = await Promise.all([
      prisma.attemptResponse.groupBy({ by: ['attemptId'], where: { attemptId: { in: liveIds }, OR: [{ selectedIds: { isEmpty: false } }, { answer: { not: null } }] }, _count: { _all: true } }),
      prisma.auditLog.groupBy({ by: ['entityId'], where: { entity: 'TestAttempt', action: 'EXAM_VIOLATION', entityId: { in: liveIds } }, _count: { _all: true } }),
      prisma.auditLog.findMany({ where: { entity: 'TestAttempt', action: { in: ['EXAM_VIOLATION', 'EXAM_EVENT'] }, createdAt: { gte: dayAgo } }, orderBy: { createdAt: 'desc' }, take: 200 }),
    ]);
    // Only events from attempts this person may see.
    const visible = await prisma.testAttempt.findMany({
      where: { ...mine(user), id: { in: recent.map((r) => r.entityId ?? '') } },
      select: { id: true, user: { select: { firstName: true, lastName: true } }, test: { select: { id: true, title: true } } },
    });
    const known = new Map(visible.map((a) => [a.id, a]));
    const done = new Map(answered.map((a) => [a.attemptId, a._count._all]));
    const flags = new Map(counts.map((c) => [c.entityId, c._count._all]));

    return NextResponse.json({
      live: live.map((a) => ({
        id: a.id, student: name(a.user), testId: a.test.id, test: a.test.title, answered: done.get(a.id) ?? 0, questions: a.test._count.questions, violations: flags.get(a.id) ?? 0,
        minutesLeft: Math.max(0, Math.ceil((a.startedAt.getTime() + a.test.durationMinutes * 60000 - Date.now()) / 60000)),
      })),
      events: recent.flatMap((r) => {
        const attempt = known.get(r.entityId ?? '');
        return attempt ? [{ id: r.id, at: r.createdAt, student: name(attempt.user), testId: attempt.test.id, test: attempt.test.title, what: String((r.metadata as { type?: string } | null)?.type ?? '').replace(/_/g, ' ').toLowerCase(), violation: r.action === 'EXAM_VIOLATION' }] : [];
      }).slice(0, 100),
    });
  } catch (error) {
    return apiError(error, 'Failed to load live exams');
  }
}

/** Ends one attempt now, marking what has been saved. */
export async function POST(request: NextRequest) {
  try {
    const user = await staff();
    const attemptId = String((await readBody(request)).attemptId ?? '');
    const allowed = await prisma.testAttempt.count({ where: { ...mine(user), id: attemptId, status: 'IN_PROGRESS' } });
    if (!allowed) return NextResponse.json({ error: 'That attempt is already closed or not yours.' }, { status: 404 });
    await gradeAttempt(attemptId);
    await recordAudit({ request, userId: user.id, userRole: user.role, action: 'FORCE_SUBMIT_EXAM', entity: 'TestAttempt', entityId: attemptId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to end the attempt');
  }
}
