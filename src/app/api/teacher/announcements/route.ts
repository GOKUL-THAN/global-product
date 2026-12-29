import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { checkRateLimit } from '@/lib/rateLimit';
import { isTeachingAdmin, ownCourseWhere, ownStudentWhere } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

const announcementSchema = z.object({
  /** "all", "course:<id>" or "batch:<id>". */
  group: z.string().regex(/^(all|(course|batch):[a-z0-9_-]+)$/i),
  includeParents: z.boolean().default(false),
  title: z.string().trim().min(2).max(150),
  message: z.string().trim().min(2).max(1000),
});

export async function GET() {
  try {
    const user = await requirePermission('teacher:portal');
    const [courses, batches, sent] = await Promise.all([
      prisma.course.findMany({ where: ownCourseWhere(user), select: { id: true, title: true }, orderBy: { title: 'asc' } }),
      prisma.batch.findMany({ where: isTeachingAdmin(user.role) ? {} : { teacher: { userId: user.id } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      prisma.auditLog.findMany({ where: { userId: user.id, action: 'TEACHER_ANNOUNCEMENT' }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, createdAt: true, newValue: true } }),
    ]);
    return NextResponse.json({ courses, batches, sent });
  } catch (error) {
    return apiError(error, 'Failed to load announcements');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requirePermission('teacher:portal');
    if (!checkRateLimit(`announce:${user.id}`, 5, 10 * 60 * 1000).allowed) {
      return NextResponse.json({ error: 'Too many announcements. Please wait a few minutes.' }, { status: 429 });
    }
    const parsed = announcementSchema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Enter a title and a message' }, { status: 400 });
    const { group, includeParents, title, message } = parsed.data;

    // The chosen group only ever narrows the teacher's own students.
    const [kind, id] = group.split(':');
    const narrow: Prisma.StudentProfileWhereInput =
      kind === 'course' ? { user: { enrolments: { some: { courseId: id } } } }
      : kind === 'batch' ? { batchStudents: { some: { batchId: id, status: 'ACTIVE' } } }
      : {};
    const students = await prisma.studentProfile.findMany({
      where: { AND: [ownStudentWhere(user), narrow, { user: { status: 'ACTIVE' } }] },
      select: { userId: true, parentLinks: { where: { verified: true }, select: { parent: { select: { userId: true } } } } },
    });
    if (!students.length) return NextResponse.json({ error: 'That group has no students of yours' }, { status: 400 });

    const studentIds = students.map((s) => s.userId);
    const parentIds = includeParents ? Array.from(new Set(students.flatMap((s) => s.parentLinks.map((l) => l.parent.userId)))) : [];
    const optedOut = new Set((await prisma.notificationPreference.findMany({
      where: { userId: { in: [...studentIds, ...parentIds] }, channel: 'IN_APP', category: 'ACADEMIC', enabled: false },
      select: { userId: true },
    })).map((p) => p.userId));

    const sender = `${user.firstName} ${user.lastName}`;
    const rows = [
      ...studentIds.map((userId) => ({ userId, link: '/student/notifications' })),
      ...parentIds.map((userId) => ({ userId, link: '/parent/notifications' })),
    ].filter((row) => !optedOut.has(row.userId)).map((row) => ({ ...row, title, message: `${message}\n— ${sender}`, type: 'INFO' }));
    const { count } = await prisma.notification.createMany({ data: rows });

    await recordAudit({ request, userId: user.id, userRole: user.role, action: 'TEACHER_ANNOUNCEMENT', entity: 'Notification', next: { title, message, group, includeParents, recipients: count } });
    return NextResponse.json({ recipients: count }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to send the announcement');
  }
}
