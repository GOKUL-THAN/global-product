import { createHash, randomUUID } from 'crypto';
import prisma from '@/lib/db';

export const VIOLATION_TYPES = ['LEFT_TAB', 'LEFT_WINDOW', 'LEFT_FULLSCREEN', 'PRINT_SCREEN'] as const;

/** Blocked actions: logged for the teacher, but not counted towards the limit. */
export const EVENT_TYPES = ['COPY_PASTE', 'RIGHT_CLICK', 'BLOCKED_KEY'] as const;

export function countViolations(attemptId: string): Promise<number> {
  return prisma.auditLog.count({ where: { entity: 'TestAttempt', entityId: attemptId, action: 'EXAM_VIOLATION' } });
}

/** Only the screen that opened the attempt last may save answers. */
export async function openSession(attemptId: string, user: { id: string; role: string }): Promise<string> {
  const key = randomUUID();
  await prisma.auditLog.create({
    data: { userId: user.id, userRole: user.role, action: 'EXAM_SESSION', entity: 'TestAttempt', entityId: attemptId, metadata: { key } },
  });
  return key;
}

export async function isCurrentSession(attemptId: string, key: string | null): Promise<boolean> {
  const latest = await prisma.auditLog.findFirst({
    where: { entity: 'TestAttempt', entityId: attemptId, action: 'EXAM_SESSION' },
    orderBy: { createdAt: 'desc' },
    select: { metadata: true },
  });
  // Attempts started before sessions were recorded have none.
  return !latest || (latest.metadata as { key?: string } | null)?.key === key;
}

/** Excludes questions in a published test the student has not finished, so practice cannot reveal answers. */
export function notInPendingExam(userId: string) {
  return { testQuestions: { none: { test: { isPublished: true, attempts: { none: { userId, status: 'GRADED' } } } } } };
}

/** The same seed always gives the same order, so a refresh does not reshuffle the paper. */
export function seededShuffle<T extends { id: string }>(items: T[], seed: string): T[] {
  const rank = (item: T) => createHash('sha1').update(seed + item.id).digest('hex');
  return [...items].sort((a, b) => rank(a).localeCompare(rank(b)));
}

/** Options such as "All of the above" or bare letters that refer to a picture must keep their order. */
export function shuffleOptions<T extends { id: string; text: string }>(options: T[], seed: string): T[] {
  const fixed = options.some((o) => /\b(above|below|both|neither)\b|\b(all|none) of\b/i.test(o.text) || /^\(?[A-H]\)?$/i.test(o.text.trim()));
  return fixed ? options : seededShuffle(options, seed);
}
