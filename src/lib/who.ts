import type { User } from '@prisma/client';
import { getCurrentUser } from './auth';
import { isTeachingAdmin } from './teacherAccess';

export const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;
export const isTeacher = (u: User) => u.role === 'TEACHER' || u.role === 'MENTOR' || isTeachingAdmin(u.role);

/** The signed-in person, or the same error the permission helpers throw. */
export async function signedIn(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return user;
}

export function allow(condition: boolean): asserts condition {
  if (!condition) throw new Error('FORBIDDEN');
}
