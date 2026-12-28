import { NextRequest, NextResponse } from 'next/server';
import { Prisma, type UserRole } from '@prisma/client';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { apiError, readJson } from '@/lib/apiAuth';
import { notifyAdmins, recordAudit } from '@/lib/audit';
import { getUserSnapshot } from '@/lib/adminAnalytics';
import { ADMIN_PANEL_ROLES } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

const patchSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'DEACTIVATED', 'PENDING_VERIFICATION']).optional(),
  role: z.enum(['STUDENT', 'PARENT', 'TEACHER', 'MENTOR', 'ADMISSION_COUNSELLOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN']).optional(),
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  email: z.string().trim().email().toLowerCase().optional(),
  phone: optionalText(30),
  student: z.object({ school: optionalText(200), city: optionalText(100), guardianName: optionalText(150), guardianPhone: optionalText(30) }).optional(),
  teacher: z.object({
    qualification: optionalText(200), experience: optionalText(200),
    subjects: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    specializations: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    isVerified: z.boolean().optional(),
  }).optional(),
});

/** Only a Super Admin may touch accounts that can themselves reach the admin panel. */
const SUPER_ONLY_TARGETS: UserRole[] = [...ADMIN_PANEL_ROLES];

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission('users:read');
    const { id } = await params;
    const snapshot = await getUserSnapshot(id);
    if (!snapshot) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    return NextResponse.json(snapshot);
  } catch (error) {
    return apiError(error, 'Failed to load user');
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePermission('users:write');
    const { id } = await params;
    const body = await readJson(request);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }
    const d = parsed.data;
    const isSuper = admin.role === 'SUPER_ADMIN';

    const target = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true, email: true, firstName: true, lastName: true, phone: true, role: true, status: true,
        studentProfile: { select: { school: true, city: true, guardianName: true, guardianPhone: true } },
        teacherProfile: { select: { qualification: true, experience: true, subjects: true, specializations: true, isVerified: true } },
      },
    });
    if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    if (d.role && !isSuper) return NextResponse.json({ error: 'Only a Super Admin can change user roles' }, { status: 403 });
    if (!isSuper && SUPER_ONLY_TARGETS.includes(target.role)) {
      return NextResponse.json({ error: 'Only a Super Admin can modify admin accounts' }, { status: 403 });
    }
    if (id === admin.id && (d.role || d.status)) {
      return NextResponse.json({ error: 'You cannot change your own role or status' }, { status: 400 });
    }

    // The first Super Admin can never be demoted, disabled or removed by another account.
    if (target.role === 'SUPER_ADMIN' && (d.role || d.status)) {
      const primary = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' }, orderBy: { createdAt: 'asc' }, select: { id: true } });
      if (primary?.id === id) return NextResponse.json({ error: 'The primary Super Admin cannot be changed' }, { status: 403 });
    }

    const userData: Prisma.UserUpdateInput = {};
    const previous: Record<string, unknown> = {};
    const next: Record<string, unknown> = {};
    const track = <K extends 'status' | 'role' | 'firstName' | 'lastName' | 'email' | 'phone'>(key: K, value: (typeof d)[K]) => {
      if (value === undefined || value === target[key]) return;
      previous[key] = target[key]; next[key] = value;
      (userData as Record<string, unknown>)[key] = value;
    };
    track('status', d.status); track('role', d.role); track('firstName', d.firstName);
    track('lastName', d.lastName); track('email', d.email); track('phone', d.phone);

    const profileChange = (section: 'student' | 'teacher') => {
      const incoming = d[section] as Record<string, unknown> | undefined;
      const current = (section === 'student' ? target.studentProfile : target.teacherProfile) as Record<string, unknown> | null;
      if (!incoming || !current) return undefined;
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(incoming)) {
        if (v === undefined || JSON.stringify(v) === JSON.stringify(current[k])) continue;
        (previous[`${section}.${k}`] = current[k]); (next[`${section}.${k}`] = v); patch[k] = v;
      }
      return Object.keys(patch).length ? patch : undefined;
    };
    const studentPatch = profileChange('student');
    const teacherPatch = profileChange('teacher');

    if (!Object.keys(next).length) return NextResponse.json({ message: 'No changes' });

    await prisma.$transaction(async (tx) => {
      if (Object.keys(userData).length) await tx.user.update({ where: { id }, data: userData });
      if (studentPatch) await tx.studentProfile.update({ where: { userId: id }, data: studentPatch });
      if (teacherPatch) await tx.teacherProfile.update({ where: { userId: id }, data: teacherPatch });
      // A new role or a suspension applies at once.
      if (next.role || (d.status && d.status !== 'ACTIVE')) await tx.session.deleteMany({ where: { userId: id } });
    });

    const roleOrStatus = Boolean(next.role || next.status);
    const action = next.role ? 'CHANGE_USER_ROLE' : next.status ? 'CHANGE_USER_STATUS' : 'UPDATE_USER';
    await recordAudit({
      request, userId: admin.id, userRole: admin.role, action, entity: 'User', entityId: id,
      previous, next, metadata: { target: target.email, targetRole: target.role },
    });
    if (roleOrStatus || ['STUDENT', 'TEACHER', 'MENTOR'].includes(target.role)) {
      await notifyAdmins({
        title: roleOrStatus ? 'Account access changed' : 'Account details modified',
        message: `${admin.firstName} ${admin.lastName} updated ${target.email}: ${Object.keys(next).join(', ')}.`,
        type: roleOrStatus ? 'WARNING' : 'INFO',
        link: `/users/${id}`,
      });
    }

    return NextResponse.json({ message: 'Updated', changed: Object.keys(next) });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ error: 'That email address is already in use.' }, { status: 409 });
    }
    return apiError(error, 'Failed to update user');
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requirePermission('users:write');
    if (admin.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Only a Super Admin can delete accounts' }, { status: 403 });
    }
    const { id } = await params;
    if (id === admin.id) return NextResponse.json({ error: 'You cannot delete your own account' }, { status: 400 });

    const target = await prisma.user.findUnique({
      where: { id }, select: { id: true, email: true, firstName: true, lastName: true, role: true, status: true, createdAt: true },
    });
    if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    if (target.role === 'SUPER_ADMIN') return NextResponse.json({ error: 'A Super Admin account cannot be deleted' }, { status: 403 });

    try {
      await prisma.user.delete({ where: { id } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2003', 'P2014'].includes(error.code)) {
        return NextResponse.json({ error: 'This account has linked records (payments, results, etc.). Deactivate it instead of deleting.' }, { status: 409 });
      }
      throw error;
    }

    await recordAudit({ request, userId: admin.id, userRole: admin.role, action: 'DELETE_USER', entity: 'User', entityId: id, previous: target });
    await notifyAdmins({ title: 'Account deleted', message: `${admin.firstName} ${admin.lastName} deleted ${target.email} (${target.role}).`, type: 'WARNING' });
    return NextResponse.json({ message: 'Deleted' });
  } catch (error) {
    return apiError(error, 'Failed to delete user');
  }
}
