import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { notifyAdmins, recordAudit } from '@/lib/audit';
import { optionalPhone } from '@/lib/fields';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  phone: optionalPhone.optional().nullable(),
  bio: z.string().max(1000).optional().nullable(),
  stream: z.string().max(100).optional().nullable(),
  school: z.string().max(200).optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional(),
  academicYear: z.string().max(50).optional().nullable(),
  guardianName: z.string().max(150).optional().nullable(),
  guardianPhone: optionalPhone.optional().nullable(),
  boardId: z.string().optional().nullable(),
  classId: z.string().optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const isExport = searchParams.get('export') === 'dpdp';

    const profile = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        bio: true,
        role: true,
        status: true,
        emailVerified: true,
        createdAt: true,
        lastLoginAt: true,
        studentProfile: {
          include: {
            board: { select: { id: true, name: true, shortName: true } },
            class: { select: { id: true, name: true, number: true } },
          },
        },
        ...(isExport
          ? {
              enrolments: { include: { course: { select: { title: true, slug: true } } } },
              testAttempts: { select: { id: true, scored: true, totalMarks: true, percentage: true, submittedAt: true } },
              diagnosticReports: true,
              certificates: true,
            }
          : {}),
      },
    });

    return NextResponse.json({ profile });
  } catch {
    return NextResponse.json({ error: 'Failed to load profile' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await readBody(request);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    if (!Object.keys(parsed.data).length) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });

    const d = parsed.data;
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: user.id },
        data: {
          ...(d.firstName !== undefined ? { firstName: d.firstName } : {}),
          ...(d.lastName !== undefined ? { lastName: d.lastName } : {}),
          ...(d.phone !== undefined ? { phone: d.phone } : {}),
          ...(d.bio !== undefined ? { bio: d.bio } : {}),
        },
        select: { id: true, firstName: true, lastName: true, phone: true, bio: true, email: true },
      });

      {
        await tx.studentProfile.upsert({
          where: { userId: user.id },
          create: {
            userId: user.id,
            stream: d.stream ?? null,
            school: d.school ?? null,
            city: d.city ?? null,
            state: d.state ?? 'Tamil Nadu',
            academicYear: d.academicYear ?? null,
            guardianName: d.guardianName ?? null,
            guardianPhone: d.guardianPhone ?? null,
            boardId: d.boardId ?? null,
            classId: d.classId ?? null,
          },
          update: {
            ...(d.stream !== undefined ? { stream: d.stream } : {}),
            ...(d.school !== undefined ? { school: d.school } : {}),
            ...(d.city !== undefined ? { city: d.city } : {}),
            ...(d.state !== undefined ? { state: d.state } : {}),
            ...(d.academicYear !== undefined ? { academicYear: d.academicYear } : {}),
            ...(d.guardianName !== undefined ? { guardianName: d.guardianName } : {}),
            ...(d.guardianPhone !== undefined ? { guardianPhone: d.guardianPhone } : {}),
            ...(d.boardId !== undefined ? { boardId: d.boardId } : {}),
            ...(d.classId !== undefined ? { classId: d.classId } : {}),
          },
        });
      }

      return u;
    });

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const key of ['firstName', 'lastName', 'phone', 'bio'] as const) {
      if (d[key] !== undefined && d[key] !== user[key]) { before[key] = user[key]; after[key] = d[key]; }
    }
    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'UPDATE_OWN_PROFILE', entity: 'User', entityId: user.id,
      previous: before, next: after, metadata: { fields: Object.keys(d) },
    });
    await notifyAdmins({
      title: 'Student profile updated',
      message: `${user.firstName} ${user.lastName} (${user.email}) updated their profile.`,
      type: 'INFO', link: `/users/${user.id}`, includeAcademic: true,
    });

    return NextResponse.json({ profile: updated });
  } catch {
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    // Self-service deactivation is for students; a staff account must not be able to lock itself out here.
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    await prisma.$transaction(async (tx) => {
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.user.update({
        where: { id: user.id },
        data: { status: 'SUSPENDED' },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'DPDP_ACCOUNT_DEACTIVATION_REQUEST',
          entity: 'User',
          entityId: user.id,
          metadata: { role: user.role, requestedAt: new Date().toISOString() },
        },
      });
    });

    return NextResponse.json({ deactivated: true });
  } catch {
    return NextResponse.json({ error: 'Failed to process deactivation request' }, { status: 500 });
  }
}
