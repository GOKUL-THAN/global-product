import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { readBody, apiError } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import { getExamConfig } from '@/lib/examConfig';
import { countViolations, EVENT_TYPES, VIOLATION_TYPES } from '@/lib/examIntegrity';

export const dynamic = 'force-dynamic';

const schema = z.object({ type: z.enum([...VIOLATION_TYPES, ...EVENT_TYPES]) });

export async function POST(request: NextRequest, { params }: { params: Promise<{ attemptId: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { attemptId } = await params;
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Invalid violation' }, { status: 400 });

    const attempt = await prisma.testAttempt.findUnique({ where: { id: attemptId }, select: { userId: true, status: true, testId: true } });
    if (!attempt || attempt.userId !== user.id) return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });

    const counted = (VIOLATION_TYPES as readonly string[]).includes(parsed.data.type);
    const action = counted ? 'EXAM_VIOLATION' : 'EXAM_EVENT';

    if (attempt.status === 'IN_PROGRESS') {
      // One action (such as Alt+Tab) fires several browser events; count it once.
      const recent = await prisma.auditLog.count({
        where: { entity: 'TestAttempt', entityId: attemptId, action, createdAt: { gt: new Date(Date.now() - (counted ? 3000 : 15000)) } },
      });
      if (!recent) {
        await recordAudit({
          request, userId: user.id, userRole: user.role, action, entity: 'TestAttempt', entityId: attemptId,
          metadata: { type: parsed.data.type },
        });
      }
    }
    const config = await getExamConfig(attempt.testId);
    return NextResponse.json({ violations: await countViolations(attemptId), maxViolations: config.maxViolations });
  } catch (error) {
    return apiError(error, 'Failed to record violation');
  }
}
