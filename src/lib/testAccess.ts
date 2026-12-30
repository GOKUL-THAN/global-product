import type { Prisma } from '@prisma/client';
import prisma from './db';
import { assignedConfigs } from './examConfig';
import { assignedTo } from './examRules';

/**
 * Tests a student may see: published and not barred. An exam assigned to chosen students, batches or
 * classes is for them alone; any other is open to all, or to the students of its course.
 */
export async function studentTestWhere(userId: string): Promise<Prisma.TestWhereInput> {
  const [configs, profile] = await Promise.all([
    assignedConfigs(),
    prisma.studentProfile.findUnique({ where: { userId }, select: { classId: true, batchStudents: { where: { status: 'ACTIVE' }, select: { batchId: true } } } }),
  ]);
  const me = { userId, classId: profile?.classId ?? null, batchIds: profile?.batchStudents.map((b) => b.batchId) ?? [] };
  const mine = configs.filter((c) => assignedTo(c, me)).map((c) => c.testId);

  return {
    isPublished: true,
    OR: [
      { id: { in: mine } },
      {
        id: { notIn: configs.map((c) => c.testId) },
        OR: [{ courseId: null }, { course: { enrolments: { some: { userId, status: { in: ['ACTIVE', 'COMPLETED'] } } } } }],
      },
    ],
    // Teachers can bar individual students from a test.
    AND: [{ OR: [{ rule: null }, { rule: { NOT: { blockedIds: { has: userId } } } }] }],
  };
}

/** Extra time allowed after the countdown ends, to cover slow networks. */
export const SUBMIT_GRACE_SECONDS = 60;

export function isAttemptExpired(startedAt: Date, durationMinutes: number): boolean {
  return Date.now() - startedAt.getTime() > (durationMinutes * 60 + SUBMIT_GRACE_SECONDS) * 1000;
}

export function canViewSolutions(test: { showResults: string; availableUntil: Date | null }): boolean {
  if (test.showResults === 'AFTER_SUBMIT') return true;
  return test.showResults === 'AFTER_DEADLINE' && !!test.availableUntil && new Date() > test.availableUntil;
}
