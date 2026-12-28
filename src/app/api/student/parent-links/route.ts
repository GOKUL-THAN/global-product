import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth';
import { apiError, readJson } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { createNotification } from '@/lib/notifications';
import { recordAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

const decisionSchema = z.object({
  linkId: z.string().min(1),
  decision: z.enum(['APPROVE', 'REMOVE']),
});

/** Parents who have asked to see, or can see, this student's records. */
export async function GET() {
  try {
    const user = await requireAuth(['STUDENT']);
    const links = await prisma.parentStudent.findMany({
      where: { student: { userId: user.id } },
      select: {
        id: true,
        verified: true,
        parent: { select: { user: { select: { firstName: true, lastName: true, email: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ links });
  } catch (error) {
    return apiError(error, 'Failed to load parent access');
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireAuth(['STUDENT']);
    const parsed = decisionSchema.safeParse(await readJson(request));
    if (!parsed.success) return NextResponse.json({ error: 'Validation failed' }, { status: 400 });

    const link = await prisma.parentStudent.findFirst({
      where: { id: parsed.data.linkId, student: { userId: user.id } },
      include: { parent: { select: { userId: true } } },
    });
    if (!link) return NextResponse.json({ error: 'Request not found' }, { status: 404 });

    const approve = parsed.data.decision === 'APPROVE';
    if (approve) {
      await prisma.parentStudent.update({ where: { id: link.id }, data: { verified: true } });
    } else {
      await prisma.parentStudent.delete({ where: { id: link.id } });
    }

    await createNotification({
      userId: link.parent.userId,
      title: approve ? 'Parent access approved' : 'Parent access removed',
      message: approve
        ? `${user.firstName} ${user.lastName} approved your request. Their progress is now visible to you.`
        : `${user.firstName} ${user.lastName} did not allow, or has removed, your access.`,
      type: approve ? 'SUCCESS' : 'WARNING',
      category: 'SYSTEM',
      link: '/parent/children',
    });
    await recordAudit({
      request, userId: user.id, userRole: user.role,
      action: approve ? 'APPROVE_PARENT_LINK' : 'REMOVE_PARENT_LINK',
      entity: 'ParentStudent', entityId: link.id,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to update parent access');
  }
}
