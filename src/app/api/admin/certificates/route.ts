import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { createNotification } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

const schema = z.object({ userId: z.string().min(1), title: z.string().trim().min(3).max(150) });

export async function POST(request: NextRequest) {
  try {
    const admin = await requirePermission('users:write');
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Enter a certificate title of at least 3 characters' }, { status: 400 });

    const student = await prisma.user.findFirst({ where: { id: parsed.data.userId, role: 'STUDENT' }, select: { id: true } });
    if (!student) return NextResponse.json({ error: 'Certificates can only be issued to students' }, { status: 400 });

    const certificate = await prisma.certificate.create({ data: { userId: student.id, title: parsed.data.title } });
    await recordAudit({ request, userId: admin.id, userRole: admin.role, action: 'ISSUE_CERTIFICATE', entity: 'User', entityId: student.id, next: { title: certificate.title, certificateNo: certificate.certificateNo } });
    await createNotification({ userId: student.id, title: 'New certificate', message: `You received a certificate: ${certificate.title}`, type: 'SUCCESS', category: 'ACADEMIC', link: '/student/certificates' });
    return NextResponse.json({ certificate }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to issue the certificate');
  }
}
