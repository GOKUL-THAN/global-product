import type { User } from '@prisma/client';
import prisma from './db';
import { isTeachingAdmin, ownCourseWhere } from './teacherAccess';

/** A parent's approved children. */
export async function childrenOf(parentUserId: string): Promise<{ id: string; name: string }[]> {
  const links = await prisma.parentStudent.findMany({
    where: { verified: true, parent: { userId: parentUserId } },
    select: { student: { select: { userId: true, user: { select: { firstName: true, lastName: true } } } } },
  });
  return links.map((l) => ({ id: l.student.userId, name: `${l.student.user.firstName} ${l.student.user.lastName}` }));
}

/** The courses and batches a person teaches, or studies in (their children's, for a parent). */
export async function groupsFor(user: User): Promise<{ id: string; name: string }[]> {
  const studentIds = user.role === 'STUDENT' ? [user.id] : user.role === 'PARENT' ? (await childrenOf(user.id)).map((c) => c.id) : null;

  const [courses, batches] = await Promise.all([
    prisma.course.findMany({
      where: studentIds ? { enrolments: { some: { userId: { in: studentIds } } } } : ownCourseWhere(user),
      select: { id: true, title: true }, orderBy: { title: 'asc' },
    }),
    prisma.batch.findMany({
      where: studentIds ? { students: { some: { status: 'ACTIVE', student: { userId: { in: studentIds } } } } } : isTeachingAdmin(user.role) ? {} : { teacher: { userId: user.id } },
      select: { id: true, name: true }, orderBy: { name: 'asc' },
    }),
  ]);
  return [...courses.map((c) => ({ id: `course:${c.id}`, name: c.title })), ...batches.map((b) => ({ id: `batch:${b.id}`, name: b.name }))];
}
