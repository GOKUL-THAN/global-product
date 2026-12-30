import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { apiError } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import { csvResponse, toCsv } from '@/lib/csv';
import prisma from '@/lib/db';
import { getExamConfig } from '@/lib/examConfig';
import { isAssigned } from '@/lib/examRules';
import { finalizeExpired } from '@/lib/gradeAttempt';
import { manageableTestWhere, ownStudentWhere } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

const name = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(['TEACHER', 'MENTOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);
    const { id } = await params;
    const test = await prisma.test.findFirst({
      where: { AND: [{ id }, manageableTestWhere(user)] },
      include: { questions: { orderBy: { number: 'asc' }, include: { question: { select: { text: true, options: { orderBy: { sortOrder: 'asc' } } } } } } },
    });
    if (!test) return NextResponse.json({ error: 'Test not found' }, { status: 404 });
    const own = { studentProfile: ownStudentWhere(user) };
    await finalizeExpired({ testId: id });

    // One student's answers and everything logged during the attempt.
    const attemptId = request.nextUrl.searchParams.get('attemptId');
    if (attemptId) {
      const attempt = await prisma.testAttempt.findFirst({ where: { id: attemptId, testId: id, user: own }, include: { responses: true } });
      if (!attempt) return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });
      const log = await prisma.auditLog.findMany({ where: { entity: 'TestAttempt', entityId: attemptId }, orderBy: { createdAt: 'asc' }, take: 500 });
      const byNumber = new Map(attempt.responses.map((r) => [r.questionNum, r]));
      return NextResponse.json({
        answers: test.questions.map((tq, i) => {
          const response = byNumber.get(tq.number);
          const options = tq.question.options;
          return {
            number: i + 1, text: tq.question.text,
            given: response?.selectedIds.length ? options.filter((o) => response.selectedIds.includes(o.id)).map((o) => o.text).join(', ') : response?.answer ?? '',
            correct: options.filter((o) => o.isCorrect).map((o) => o.text).join(', '),
            isCorrect: response?.isCorrect ?? null, marks: response?.marksAwarded ?? null, flagged: response?.flagged ?? false,
          };
        }),
        log: log.map((l) => ({
          at: l.createdAt, ip: l.ipAddress,
          what: l.action === 'EXAM_SESSION' ? 'Exam screen opened' : l.action === 'SUBMIT_EXAM' ? 'Submitted' : String((l.metadata as { type?: string } | null)?.type ?? l.action).replace(/_/g, ' ').toLowerCase(),
          violation: l.action === 'EXAM_VIOLATION',
        })),
      });
    }

    const config = await getExamConfig(id);
    const [attempts, eligible] = await Promise.all([
      prisma.testAttempt.findMany({ where: { testId: id, user: own }, include: { user: { select: { firstName: true, lastName: true, email: true } } }, orderBy: { startedAt: 'desc' }, take: 5000 }),
      prisma.studentProfile.findMany({
        where: {
          AND: [
            ownStudentWhere(user),
            { user: { role: 'STUDENT', status: 'ACTIVE' } },
            isAssigned(config)
              ? { OR: [{ userId: { in: config.studentIds } }, { classId: { in: config.classIds } }, { batchStudents: { some: { status: 'ACTIVE', batchId: { in: config.batchIds } } } }] }
              : test.courseId ? { user: { enrolments: { some: { courseId: test.courseId } } } } : {},
          ],
        },
        select: { userId: true, user: { select: { firstName: true, lastName: true } } }, take: 5000,
      }),
    ]);
    const events = await prisma.auditLog.groupBy({ by: ['entityId'], where: { entity: 'TestAttempt', action: 'EXAM_VIOLATION', entityId: { in: attempts.map((a) => a.id) } }, _count: { _all: true } });
    const violations = new Map(events.map((e) => [e.entityId, e._count._all]));

    const best = new Map<string, number>();
    for (const a of attempts) if (a.percentage !== null) best.set(a.userId, Math.max(best.get(a.userId) ?? 0, a.percentage));
    const scores = Array.from(best.values());
    const rows = attempts.map((a) => ({
      id: a.id, name: name(a.user), email: a.user.email, status: a.status, startedAt: a.startedAt, scored: a.scored, totalMarks: a.totalMarks, percentage: a.percentage,
      minutes: a.timeSpentSec === null ? null : Math.round(a.timeSpentSec / 60), violations: violations.get(a.id) ?? 0,
      rank: a.percentage === null ? null : 1 + scores.filter((s) => s > (a.percentage as number)).length,
      passed: test.passingMarks === null || a.scored === null ? null : a.scored >= test.passingMarks,
    })).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9));

    if (request.nextUrl.searchParams.get('format') === 'csv') {
      await recordAudit({ request, userId: user.id, userRole: user.role, action: 'EXPORT_EXAM_REPORT', entity: 'Test', entityId: id });
      return csvResponse(`exam-${test.slug}`, toCsv(
        ['Rank', 'Student', 'Email', 'Status', 'Score', 'Out of', 'Percentage', 'Minutes', 'Violations', 'Passed'],
        rows.map((r) => [r.rank, r.name, r.email, r.status, r.scored, r.totalMarks, r.percentage, r.minutes, r.violations, r.passed === null ? '' : r.passed ? 'Yes' : 'No']),
      ));
    }

    const stats = await prisma.attemptResponse.groupBy({ by: ['questionNum', 'isCorrect'], where: { attempt: { testId: id, user: own, status: 'GRADED' } }, _count: { _all: true } });
    const started = new Set(attempts.map((a) => a.userId));
    return NextResponse.json({
      title: test.title,
      summary: {
        assigned: eligible.length,
        started: started.size,
        completed: new Set(attempts.filter((a) => a.status !== 'IN_PROGRESS').map((a) => a.userId)).size,
        average: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
        highest: scores.length ? Math.max(...scores) : null,
      },
      rows,
      notStarted: eligible.filter((s) => !started.has(s.userId)).map((s) => name(s.user)),
      questions: test.questions.map((tq, i) => {
        const of = stats.filter((s) => s.questionNum === tq.number);
        const answered = of.filter((s) => s.isCorrect !== null).reduce((n, s) => n + s._count._all, 0);
        const right = of.find((s) => s.isCorrect === true)?._count._all ?? 0;
        return { number: i + 1, text: tq.question.text, answered, correctPercent: answered ? Math.round((right / answered) * 100) : null };
      }),
    });
  } catch (error) {
    return apiError(error, 'Failed to load the report');
  }
}
