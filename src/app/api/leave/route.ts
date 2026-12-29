import { NextRequest, NextResponse } from 'next/server';
import type { User } from '@prisma/client';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { todayIST } from '@/lib/dates';
import { createLeave, findLeave, leaveDateError, listLeave, saveLeave } from '@/lib/leave';
import { createNotification } from '@/lib/notifications';
import { checkRateLimit } from '@/lib/rateLimit';
import { studentContactWhere } from '@/lib/studentContacts';
import { isTeachingAdmin, ownStudentWhere, } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const createSchema = z.object({ studentUserId: z.string().min(1), from: day, to: day, reason: z.string().trim().min(3).max(500) });
const changeSchema = z.object({ id: z.string().min(1), status: z.enum(['APPROVED', 'REJECTED', 'CANCELLED']), note: z.string().trim().max(300).optional() });

const isReviewer = (user: User) => isTeachingAdmin(user.role) || user.role === 'TEACHER' || user.role === 'MENTOR';

/** The students this person may see requests for, and may request for. `null` means everyone. */
async function scope(user: User): Promise<{ id: string; name: string }[] | null> {
  if (isTeachingAdmin(user.role)) return null;
  const where =
    user.role === 'STUDENT' ? { userId: user.id }
    : user.role === 'PARENT' ? { parentLinks: { some: { verified: true, parent: { userId: user.id } } } }
    : user.role === 'TEACHER' || user.role === 'MENTOR' ? ownStudentWhere(user)
    : { id: 'none' };
  const students = await prisma.studentProfile.findMany({ where, select: { user: { select: { id: true, firstName: true, lastName: true } } } });
  return students.map((s) => ({ id: s.user.id, name: `${s.user.firstName} ${s.user.lastName}` }));
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const students = await scope(user);
    return NextResponse.json({
      requests: await listLeave(students?.map((s) => s.id)),
      canRequest: user.role === 'STUDENT' || user.role === 'PARENT',
      canReview: isReviewer(user),
      students: user.role === 'STUDENT' || user.role === 'PARENT' ? students : [],
    });
  } catch (error) {
    return apiError(error, 'Failed to load leave requests');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT' && user.role !== 'PARENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (!checkRateLimit(`leave:${user.id}`, 5, 10 * 60 * 1000).allowed) return NextResponse.json({ error: 'Too many requests. Please wait a few minutes.' }, { status: 429 });

    const parsed = createSchema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Enter the dates and a reason' }, { status: 400 });
    const { studentUserId, from, to, reason } = parsed.data;
    const student = (await scope(user))?.find((s) => s.id === studentUserId);
    if (!student) return NextResponse.json({ error: 'You cannot request leave for that student' }, { status: 403 });
    const dateError = leaveDateError(from, to, todayIST());
    if (dateError) return NextResponse.json({ error: dateError }, { status: 400 });

    const name = `${user.firstName} ${user.lastName}`;
    const leave = await createLeave({ studentUserId, studentName: student.name, requestedById: user.id, requestedByName: name, from, to, reason });
    const staff = await prisma.user.findMany({ where: studentContactWhere(studentUserId), select: { id: true, role: true } });
    await Promise.all(staff.map((s) => createNotification({
      userId: s.id, title: 'Leave request', message: `${student.name}: ${from} to ${to}`, category: 'ACADEMIC',
      link: s.role === 'TEACHER' || s.role === 'MENTOR' ? '/teacher/leave' : undefined,
    })));
    await recordAudit({ request, userId: user.id, userRole: user.role, action: 'REQUEST_LEAVE', entity: 'User', entityId: studentUserId, next: { from, to } });
    return NextResponse.json({ leave }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to send the request');
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const parsed = changeSchema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    const { id, status, note } = parsed.data;

    const leave = await findLeave(id);
    const students = await scope(user);
    if (!leave || (students && !students.some((s) => s.id === leave.studentUserId))) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    const allowed = status === 'CANCELLED' ? leave.requestedById === user.id : isReviewer(user);
    if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (leave.status !== 'PENDING') return NextResponse.json({ error: 'This request has already been decided' }, { status: 409 });

    await saveLeave({ ...leave, status, note: note || undefined, reviewedByName: status === 'CANCELLED' ? undefined : `${user.firstName} ${user.lastName}` });
    if (status !== 'CANCELLED') {
      const parents = await prisma.parentStudent.findMany({ where: { verified: true, student: { userId: leave.studentUserId } }, select: { parent: { select: { userId: true } } } });
      const message = `${leave.studentName}: ${leave.from} to ${leave.to}${note ? ` — ${note}` : ''}`;
      await Promise.all([
        createNotification({ userId: leave.studentUserId, title: `Leave ${status.toLowerCase()}`, message, category: 'ACADEMIC', link: '/student/leave' }),
        ...parents.map((p) => createNotification({ userId: p.parent.userId, title: `Leave ${status.toLowerCase()}`, message, category: 'ACADEMIC', link: '/parent/leave' })),
      ]);
    }
    await recordAudit({ request, userId: user.id, userRole: user.role, action: `LEAVE_${status}`, entity: 'User', entityId: leave.studentUserId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to update the request');
  }
}
