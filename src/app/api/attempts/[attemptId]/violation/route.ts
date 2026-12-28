import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { readBody, apiError } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import { countViolations, MAX_VIOLATIONS, VIOLATION_TYPES } from '@/lib/examIntegrity';

export const dynamic = 'force-dynamic';

const schema = z.object({ type: z.enum(VIOLATION_TYPES) });

export async function POST(request: NextRequest, { params }: { params: Promise<{ attemptId: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { attemptId } = await params;
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Invalid violation' }, { status: 400 });

    const attempt = await prisma.testAttempt.findUnique({ where: { id: attemptId }, select: { userId: true, status: true } });
    if (!attempt || attempt.userId !== user.id) return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });

    if (attempt.status === 'IN_PROGRESS') {
      // One action (such as Alt+Tab) fires several browser events; count it once.
      const recent = await prisma.auditLog.count({
        where: { entity: 'TestAttempt', entityId: attemptId, action: 'EXAM_VIOLATION', createdAt: { gt: new Date(Date.now() - 3000) } },
      });
      if (!recent) {
        await recordAudit({
          request, userId: user.id, userRole: user.role, action: 'EXAM_VIOLATION', entity: 'TestAttempt', entityId: attemptId,
          metadata: { type: parsed.data.type },
        });
      }
    }
    return NextResponse.json({ violations: await countViolations(attemptId), maxViolations: MAX_VIOLATIONS });
  } catch (error) {
    return apiError(error, 'Failed to record violation');
  }
}
