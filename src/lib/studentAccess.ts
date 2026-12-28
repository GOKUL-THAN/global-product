import prisma from '@/lib/db';

/**
 * Students a teacher has barred from writing an assignment or their question bank. Kept in
 * SiteConfig rows (tests have their own TestRule table), so no database change is needed.
 */
const ASSIGNMENT = 'access.assignment.';
const BANK = 'access.bank.';

export const assignmentKey = (assignmentId: string) => `${ASSIGNMENT}${assignmentId}`;
export const bankKey = (authorId: string) => `${BANK}${authorId}`;

export async function blockedIds(key: string): Promise<string[]> {
  const row = await prisma.siteConfig.findUnique({ where: { key } });
  return (row?.value as { blockedIds?: string[] } | null)?.blockedIds ?? [];
}

export async function saveBlockedIds(key: string, ids: string[]): Promise<void> {
  const value = { blockedIds: ids };
  await prisma.siteConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
}

async function keysBlocking(prefix: string, userId: string): Promise<string[]> {
  const rows = await prisma.siteConfig.findMany({
    where: { key: { startsWith: prefix }, value: { path: ['blockedIds'], array_contains: userId } },
    select: { key: true },
  });
  return rows.map((row) => row.key.slice(prefix.length));
}

/** Assignment ids this student may not see or write. */
export const blockedAssignmentIds = (userId: string) => keysBlocking(ASSIGNMENT, userId);

/** Teachers who have barred this student from their question bank. */
export const bankAuthorsBlocking = (userId: string) => keysBlocking(BANK, userId);
