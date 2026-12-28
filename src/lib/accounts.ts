import { Prisma, type UserRole } from '@prisma/client';
import prisma from '@/lib/db';
import { generateResetToken, hashResetToken } from '@/lib/auth';

export const SETUP_LINK_HOURS = 24;

/** A one-time link for choosing a password. Only its hash is stored. */
export async function issueSetupLink(userId: string, appUrl: string): Promise<{ setupUrl: string; expiresAt: Date }> {
  const token = generateResetToken();
  const expiresAt = new Date(Date.now() + SETUP_LINK_HOURS * 60 * 60 * 1000);
  await prisma.user.update({ where: { id: userId }, data: { resetToken: hashResetToken(token), resetExpiry: expiresAt } });
  const url = new URL('/reset-password', appUrl);
  url.searchParams.set('token', token);
  return { setupUrl: url.toString(), expiresAt };
}

export function appUrl(): string | null {
  return process.env.NEXT_PUBLIC_APP_URL || (process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : null);
}

/** Student profile ids for a list of student emails or user IDs; names any that match nobody. */
export async function findStudents(refs: string[]): Promise<{ ids: string[]; missing: string[] }> {
  const ids: string[] = [];
  const missing: string[] = [];
  for (const ref of refs) {
    const student = await prisma.user.findFirst({
      where: {
        role: 'STUDENT' as UserRole,
        OR: [{ email: ref.toLowerCase() }, { detail: { is: { loginId: ref.toUpperCase() } } }],
      } satisfies Prisma.UserWhereInput,
      select: { studentProfile: { select: { id: true } } },
    });
    if (student?.studentProfile) ids.push(student.studentProfile.id);
    else missing.push(ref);
  }
  return { ids, missing };
}
