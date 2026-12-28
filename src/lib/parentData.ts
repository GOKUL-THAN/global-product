import type { Prisma } from '@prisma/client';
import prisma from './db';

/**
 * The signed-in parent's children. Each page names the records it shows, because every extra
 * relation is another trip to the database.
 */
export async function getParentLinkedChildren<T extends Prisma.StudentProfileInclude>(parentUserId: string, include: T) {
  const links = await prisma.parentStudent.findMany({
    // Only links the student has approved.
    where: { parent: { userId: parentUserId }, verified: true },
    include: { student: { include: include as Prisma.StudentProfileInclude } },
  });
  return links as unknown as Prisma.ParentStudentGetPayload<{ include: { student: { include: T } } }>[];
}

export const childName = { select: { firstName: true, lastName: true } } satisfies Prisma.UserDefaultArgs;
