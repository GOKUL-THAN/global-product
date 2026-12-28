import type { Prisma, UserRole } from '@prisma/client';

/** Academic admins and super admins may manage everyone's content from the teacher portal. */
export function isTeachingAdmin(role: UserRole): boolean {
  return role === 'ACADEMIC_ADMIN' || role === 'SUPER_ADMIN';
}

/** Courses the signed-in person teaches or created. */
export function ownCourseWhere(user: { id: string; role: UserRole }): Prisma.CourseWhereInput {
  if (isTeachingAdmin(user.role)) return {};
  return { OR: [{ creatorId: user.id }, { instructor: { userId: user.id } }] };
}

/** Students enrolled in the teacher's courses or placed in a batch they teach. */
export function ownStudentWhere(user: { id: string; role: UserRole }): Prisma.StudentProfileWhereInput {
  if (isTeachingAdmin(user.role)) return {};
  return {
    OR: [
      { user: { enrolments: { some: { course: ownCourseWhere(user) } } } },
      { batchStudents: { some: { status: 'ACTIVE', batch: { teacher: { userId: user.id } } } } },
    ],
  };
}

/** Tests a teacher may control: those open to all students, or belonging to their own course. */
export function manageableTestWhere(user: { id: string; role: UserRole }): Prisma.TestWhereInput {
  return isTeachingAdmin(user.role) ? {} : { OR: [{ courseId: null }, { course: ownCourseWhere(user) }] };
}

/** Manageable tests whose questions may still change: unpublished and never attempted. */
export function draftTestWhere(user: { id: string; role: UserRole }): Prisma.TestWhereInput {
  return { isPublished: false, attempts: { none: {} }, ...manageableTestWhere(user) };
}
