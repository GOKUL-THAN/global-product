import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { apiError } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { ownStudentWhere } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

/** Recent attempts by the teacher's students that broke exam rules or were opened more than once. */
export async function GET() {
  try {
    const user = await requireAuth(['TEACHER', 'MENTOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);
    const events = await prisma.auditLog.findMany({
      where: { entity: 'TestAttempt', action: { in: ['EXAM_VIOLATION', 'EXAM_SESSION'] } },
      select: { entityId: true, action: true, ipAddress: true },
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });
    const counts = new Map<string, { violations: number; sessions: number; networks: Set<string> }>();
    for (const e of events) {
      if (!e.entityId) continue;
      const c = counts.get(e.entityId) ?? { violations: 0, sessions: 0, networks: new Set<string>() };
      if (e.action === 'EXAM_VIOLATION') c.violations++;
      else {
        c.sessions++;
        if (e.ipAddress) c.networks.add(e.ipAddress);
      }
      counts.set(e.entityId, c);
    }
    const ids = Array.from(counts).filter(([, c]) => c.violations > 0 || c.sessions > 1).map(([id]) => id);
    const attempts = await prisma.testAttempt.findMany({
      where: { id: { in: ids }, user: { studentProfile: ownStudentWhere(user) } },
      select: { id: true, startedAt: true, status: true, percentage: true, user: { select: { firstName: true, lastName: true } }, test: { select: { title: true } } },
      orderBy: { startedAt: 'desc' },
      take: 50,
    });
    return NextResponse.json({ attempts: attempts.map(({ user: { firstName, lastName }, ...a }) => ({ ...a, user: { name: `${firstName} ${lastName}` }, violations: counts.get(a.id)!.violations, sessions: counts.get(a.id)!.sessions, networks: counts.get(a.id)!.networks.size })) });
  } catch (error) {
    return apiError(error, 'Failed to load exam reports');
  }
}
