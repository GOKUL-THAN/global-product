import type { Prisma } from '@prisma/client';

/** The staff a student may write to: their own teachers, and the academic office. */
export function studentContactWhere(userId: string): Prisma.UserWhereInput {
  return {
    status: 'ACTIVE',
    OR: [
      { role: { in: ['ACADEMIC_ADMIN', 'SUPER_ADMIN'] } },
      {
        role: { in: ['TEACHER', 'MENTOR'] },
        teacherProfile: {
          OR: [
            { courses: { some: { enrolments: { some: { userId } } } } },
            { batches: { some: { students: { some: { status: 'ACTIVE', student: { userId } } } } } },
          ],
        },
      },
    ],
  };
}
