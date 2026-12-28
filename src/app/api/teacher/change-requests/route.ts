import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { apiError, readJson } from '@/lib/apiAuth';
import { notifyAdmins, recordAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

const schema = z.object({
  summary: z.string().trim().min(3).max(300),
  qualification: z.string().trim().max(200).optional(),
  experience: z.string().trim().max(200).optional(),
  subjects: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  specializations: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
});

/** A teacher proposes a change to credentials or subjects; an admin approves it before it applies. */
export async function POST(request: NextRequest) {
  try {
    const user = await requirePermission('teacher:portal');
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return NextResponse.json({ error: 'Validation failed' }, { status: 400 });
    const { summary, ...payload } = parsed.data;
    if (!Object.keys(payload).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });

    const waiting = await prisma.changeRequest.findFirst({
      where: { requesterId: user.id, entity: 'TeacherProfile', status: 'PENDING' },
      select: { id: true },
    });
    const created = waiting
      ? await prisma.changeRequest.update({ where: { id: waiting.id }, data: { summary, payload } })
      : await prisma.changeRequest.create({ data: { requesterId: user.id, entity: 'TeacherProfile', entityId: user.id, summary, payload } });
    await recordAudit({ request, userId: user.id, userRole: user.role, action: 'SUBMIT_CHANGE_REQUEST', entity: 'ChangeRequest', entityId: created.id, next: payload });
    await notifyAdmins({ title: 'Teacher update awaiting approval', message: `${user.firstName} ${user.lastName}: ${summary}`, type: 'INFO', link: '/approvals', includeAcademic: true });
    return NextResponse.json({ id: created.id, status: created.status }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to submit request');
  }
}

export async function GET() {
  try {
    const user = await requirePermission('teacher:portal');
    const requests = await prisma.changeRequest.findMany({ where: { requesterId: user.id }, orderBy: { createdAt: 'desc' }, take: 50 });
    return NextResponse.json({ requests });
  } catch (error) {
    return apiError(error, 'Failed to load requests');
  }
}
