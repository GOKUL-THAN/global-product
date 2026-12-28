import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { apiError, readJson } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import { appUrl, findStudents, issueSetupLink } from '@/lib/accounts';
import { ADMIN_PANEL_ROLES } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

const schema = z.object({
  action: z.enum(['unlock', 'revoke_sessions', 'reset_mfa', 'reset_link', 'link_student']),
  student: z.string().trim().min(1).max(254).optional(),
  sessionId: z.string().optional(),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePermission('users:write');
    const { id } = await params;
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return NextResponse.json({ error: 'Validation failed' }, { status: 400 });

    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, role: true } });
    if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    if (admin.role !== 'SUPER_ADMIN' && ADMIN_PANEL_ROLES.includes(target.role)) {
      return NextResponse.json({ error: 'Only a Super Admin can manage admin accounts' }, { status: 403 });
    }

    const { action, sessionId, student } = parsed.data;
    let link: { setupUrl: string; expiresAt: Date } | null = null;
    if (action === 'unlock') {
      await prisma.user.update({ where: { id }, data: { lockedUntil: null, failedLoginCount: 0 } });
    } else if (action === 'revoke_sessions') {
      await prisma.session.deleteMany({ where: { userId: id, ...(sessionId ? { id: sessionId } : {}) } });
    } else if (action === 'reset_link') {
      const base = appUrl();
      if (!base) return NextResponse.json({ error: 'Setup links are not configured.' }, { status: 500 });
      link = await issueSetupLink(id, base);
    } else if (action === 'link_student') {
      const parent = await prisma.parentProfile.findUnique({ where: { userId: id }, select: { id: true } });
      if (!parent) return NextResponse.json({ error: 'This is not a parent account.' }, { status: 400 });
      const found = await findStudents(student ? [student] : []);
      if (!found.ids.length) return NextResponse.json({ error: 'No student found with that email or user ID.' }, { status: 404 });
      const existing = await prisma.parentStudent.findFirst({ where: { parentId: parent.id, studentId: found.ids[0] } });
      if (existing) await prisma.parentStudent.update({ where: { id: existing.id }, data: { verified: true } });
      else await prisma.parentStudent.create({ data: { parentId: parent.id, studentId: found.ids[0], verified: true } });
    } else {
      if (admin.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Only a Super Admin can reset MFA' }, { status: 403 });
      await prisma.user.update({ where: { id }, data: { mfaEnabled: false, mfaSecret: null, mfaBackupCodes: [] } });
      await prisma.session.deleteMany({ where: { userId: id } });
    }

    await recordAudit({
      request, userId: admin.id, userRole: admin.role, entity: 'User', entityId: id,
      action: { unlock: 'UNLOCK_ACCOUNT', revoke_sessions: 'REVOKE_SESSIONS', reset_mfa: 'RESET_MFA', reset_link: 'PASSWORD_RESET_ISSUED', link_student: 'LINK_PARENT_STUDENT' }[action],
      metadata: { target: target.email, ...(sessionId ? { sessionId } : {}) },
    });
    return NextResponse.json({ message: 'Done', ...link });
  } catch (error) {
    return apiError(error, 'Action failed');
  }
}
