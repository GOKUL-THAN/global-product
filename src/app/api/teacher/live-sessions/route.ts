import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { httpUrl } from '@/lib/fields';
import { isTeachingAdmin } from '@/lib/teacherAccess';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const sessionSchema = z.object({
  title: z.string().trim().min(3).max(200),
  courseId: z.string().optional().nullable(),
  meetingUrl: httpUrl.optional().or(z.literal('')),
  provider: z.string().max(50).default('Google Meet'),
  startTime: z.string().datetime({ offset: true }),
  endTime: z.string().datetime({ offset: true }),
  recordingUrl: httpUrl.optional().or(z.literal('')),
}).refine((v) => new Date(v.endTime) > new Date(v.startTime), {
  message: 'End time must be after the start time',
  path: ['endTime'],
});

const updateSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['SCHEDULED', 'LIVE', 'COMPLETED', 'CANCELLED']).optional(),
  recordingUrl: httpUrl.optional().or(z.literal('')),
});

export async function GET() {
  try {
    const user = await requirePermission('teacher:portal');
    const teacher = await prisma.teacherProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id },
      update: {},
    });

    const isAdmin = ['ACADEMIC_ADMIN', 'SUPER_ADMIN'].includes(user.role);
    const sessions = await prisma.liveSession.findMany({
      where: isAdmin ? {} : { instructorId: teacher.id },
      orderBy: { startTime: 'desc' },
      take: 50,
    });

    return NextResponse.json({ sessions });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to load live sessions' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requirePermission('teacher:portal');
    const teacher = await prisma.teacherProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id },
      update: {},
    });

    const body = await readBody(request);
    const parsed = sessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Validation failed' }, { status: 400 });
    }

    const session = await prisma.liveSession.create({
      data: {
        title: parsed.data.title,
        instructorId: teacher.id,
        courseId: parsed.data.courseId || null,
        meetingUrl: parsed.data.meetingUrl || null,
        provider: parsed.data.provider,
        startTime: new Date(parsed.data.startTime),
        endTime: new Date(parsed.data.endTime),
        recordingUrl: parsed.data.recordingUrl || null,
      },
    });

    return NextResponse.json({ session }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to schedule live session' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requirePermission('teacher:portal');
    const parsed = updateSchema.safeParse(await readBody(request));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Validation failed' }, { status: 400 });
    }
    const body = parsed.data;

    const own = await prisma.liveSession.count({
      where: { id: body.id, ...(isTeachingAdmin(user.role) ? {} : { instructor: { userId: user.id } }) },
    });
    if (!own) return NextResponse.json({ error: 'Session not found' }, { status: 404 });

    const session = await prisma.liveSession.update({
      where: { id: body.id },
      data: {
        ...(body.status ? { status: body.status } : {}),
        ...(body.recordingUrl !== undefined ? { recordingUrl: body.recordingUrl || null } : {}),
      },
    });

    return NextResponse.json({ session });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to update session' }, { status: 500 });
  }
}
