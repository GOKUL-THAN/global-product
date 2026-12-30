import prisma from './db';
import { standing } from './deskTypes';
import { canViewSolutions } from './testAccess';

/** A student's place in each test they finished. No other student is named. */
export async function ranksFor(userId: string) {
  const done = { status: { in: ['SUBMITTED', 'GRADED'] }, percentage: { not: null } };
  const mine = await prisma.testAttempt.groupBy({ by: ['testId'], where: { userId, ...done }, _max: { percentage: true, submittedAt: true } });
  if (!mine.length) return [];
  const testIds = mine.map((m) => m.testId);
  const [tests, everyone] = await Promise.all([
    prisma.test.findMany({ where: { id: { in: testIds } }, select: { id: true, title: true, showResults: true, availableUntil: true } }),
    prisma.testAttempt.groupBy({ by: ['testId', 'userId'], where: { testId: { in: testIds }, ...done, user: { role: 'STUDENT' } }, _max: { percentage: true } }),
  ]);
  return mine
    .sort((a, b) => (b._max.submittedAt?.getTime() ?? 0) - (a._max.submittedAt?.getTime() ?? 0))
    .flatMap((m) => {
      const test = tests.find((t) => t.id === m.testId);
      // Ranks appear only once the test's results are open.
      if (!test || !canViewSolutions(test)) return [];
      const score = m._max.percentage as number;
      return [{ testId: test.id, title: test.title, score: Math.round(score), ...standing(score, everyone.filter((e) => e.testId === test.id).map((e) => e._max.percentage as number)) }];
    });
}
