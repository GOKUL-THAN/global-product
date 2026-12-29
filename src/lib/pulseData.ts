import type { Prisma } from '@prisma/client';
import prisma from './db';
import { computePulse, type Pulse } from './pulse';

export interface StudentPulse {
  profileId: string;
  userId: string;
  name: string;
  className: string | null;
  board: string | null;
  pulse: Pulse;
}

/** Pulses for many students in a fixed number of queries. Callers decide who may be seen. */
export async function loadPulses(where: Prisma.StudentProfileWhereInput, take = 200): Promise<StudentPulse[]> {
  const now = new Date();
  const [profiles, assignments, blocks] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { AND: [where, { user: { role: 'STUDENT', status: 'ACTIVE' } }] },
      take,
      orderBy: { user: { firstName: 'asc' } },
      select: {
        id: true,
        class: { select: { name: true } },
        board: { select: { shortName: true } },
        attendances: { select: { date: true, status: true }, orderBy: { date: 'desc' }, take: 60 },
        user: {
          select: {
            id: true, firstName: true, lastName: true, createdAt: true,
            enrolments: { select: { courseId: true, progress: true } },
            testAttempts: {
              where: { status: { in: ['SUBMITTED', 'GRADED'] } },
              orderBy: { createdAt: 'desc' }, take: 30,
              select: { createdAt: true, submittedAt: true, percentage: true, test: { select: { examCategory: true, course: { select: { subject: { select: { name: true } } } } } } },
            },
            assignments: { select: { assignmentId: true, submittedAt: true, marks: true, assignment: { select: { totalMarks: true } } } },
            _count: { select: { doubts: { where: { status: { in: ['OPEN', 'ASSIGNED'] } } } } },
          },
        },
      },
    }),
    prisma.assignment.findMany({ where: { isPublished: true, dueDate: { lt: now } }, select: { id: true, courseId: true, dueDate: true } }),
    prisma.siteConfig.findMany({ where: { key: { startsWith: 'access.assignment.' } } }),
  ]);

  const blocked = new Map(blocks.map((row) => [row.key.slice('access.assignment.'.length), (row.value as { blockedIds?: string[] } | null)?.blockedIds ?? []]));

  return profiles.map((p) => {
    const courses = new Set(p.user.enrolments.map((e) => e.courseId));
    const submitted = new Set(p.user.assignments.map((s) => s.assignmentId));
    const due = assignments.filter((a) =>
      (a.courseId === null || courses.has(a.courseId)) &&
      (a.dueDate as Date) >= p.user.createdAt &&
      !blocked.get(a.id)?.includes(p.user.id));

    return {
      profileId: p.id,
      userId: p.user.id,
      name: `${p.user.firstName} ${p.user.lastName}`,
      className: p.class?.name ?? null,
      board: p.board?.shortName ?? null,
      pulse: computePulse({
        attendance: p.attendances,
        attempts: p.user.testAttempts.map((a) => ({
          at: a.submittedAt ?? a.createdAt,
          percentage: a.percentage,
          subject: a.test.course?.subject?.name ?? a.test.examCategory ?? 'General',
        })),
        submissions: p.user.assignments.map((s) => ({ at: s.submittedAt, marks: s.marks, totalMarks: s.assignment.totalMarks })),
        assignmentsDue: due.length,
        assignmentsOverdue: due.filter((a) => !submitted.has(a.id)).length,
        courseProgress: p.user.enrolments.map((e) => e.progress),
        openDoubts: p.user._count.doubts,
      }, now),
    };
  });
}

/** Lowest score first; students without enough records go last. */
export const byNeed = (a: StudentPulse, b: StudentPulse) => (a.pulse.score ?? 101) - (b.pulse.score ?? 101);
