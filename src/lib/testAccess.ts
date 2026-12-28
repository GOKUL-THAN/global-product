import type { Prisma } from '@prisma/client';

/** Tests a student may see: published, and either open to all or part of a course they are enrolled in. */
export function studentTestWhere(userId: string): Prisma.TestWhereInput {
  return {
    isPublished: true,
    OR: [
      { courseId: null },
      { course: { enrolments: { some: { userId, status: { in: ['ACTIVE', 'COMPLETED'] } } } } },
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
