import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';

export const dynamic = 'force-dynamic';

const schema = z.object({ activityId: z.string().min(1), cancel: z.boolean().default(false) });
const LIVE = { not: 'CANCELLED' };

export async function GET() {
  try {
    const user = await requirePermission('student:portal');
    const activities = await prisma.activity.findMany({
      where: { isPublished: true },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, title: true, category: true, description: true, eligibility: true, scheduleText: true, location: true, capacity: true, registrationOpen: true,
        registrations: { where: { userId: user.id, status: LIVE }, select: { status: true } },
        _count: { select: { registrations: { where: { status: LIVE } } } },
      },
    });
    return NextResponse.json({ activities });
  } catch (error) {
    return apiError(error, 'Failed to load activities');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requirePermission('student:portal');
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Choose an activity' }, { status: 400 });
    const { activityId, cancel } = parsed.data;

    const activity = await prisma.activity.findFirst({
      where: { id: activityId, isPublished: true },
      select: { capacity: true, registrationOpen: true, _count: { select: { registrations: { where: { status: LIVE } } } } },
    });
    if (!activity) return NextResponse.json({ error: 'Activity not found' }, { status: 404 });
    const mine = await prisma.activityRegistration.findFirst({ where: { activityId, userId: user.id } });

    if (cancel) {
      // Only a registration not yet acted on can be withdrawn.
      await prisma.activityRegistration.updateMany({ where: { activityId, userId: user.id, status: 'REGISTERED' }, data: { status: 'CANCELLED' } });
      return NextResponse.json({ ok: true });
    }
    if (mine && mine.status !== 'CANCELLED') return NextResponse.json({ ok: true });
    if (!activity.registrationOpen) return NextResponse.json({ error: 'Registration is closed' }, { status: 409 });
    if (activity.capacity !== null && activity._count.registrations >= activity.capacity) {
      return NextResponse.json({ error: 'This activity is full' }, { status: 409 });
    }

    const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id }, select: { guardianPhone: true, class: { select: { name: true } } } });
    const data = { studentName: `${user.firstName} ${user.lastName}`, email: user.email, phone: user.phone ?? profile?.guardianPhone ?? '', grade: profile?.class?.name ?? null, status: 'REGISTERED' };
    if (mine) await prisma.activityRegistration.update({ where: { id: mine.id }, data });
    else await prisma.activityRegistration.create({ data: { ...data, activityId, userId: user.id } });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to update your registration');
  }
}
