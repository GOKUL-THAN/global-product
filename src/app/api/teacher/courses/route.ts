import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { httpUrl } from '@/lib/fields';
import { ownCourseWhere } from '@/lib/teacherAccess';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const createModuleSchema = z.object({
  action: z.literal('CREATE_MODULE'),
  courseId: z.string().min(1),
  title: z.string().trim().min(2).max(200),
  description: z.string().max(1000).optional(),
});

const createLessonSchema = z.object({
  action: z.literal('CREATE_LESSON'),
  moduleId: z.string().min(1),
  title: z.string().trim().min(2).max(200),
  content: z.string().max(20000).optional(),
  videoUrl: httpUrl.optional().or(z.literal('')),
  duration: z.number().int().min(1).max(600).optional(),
  isFree: z.boolean().default(false),
  isPublished: z.boolean().default(true),
  resourceTitle: z.string().max(200).optional(),
  resourceUrl: httpUrl.optional().or(z.literal('')),
});

export async function GET() {
  try {
    const user = await requirePermission('teacher:portal');
    const teacher = await prisma.teacherProfile.findUnique({ where: { userId: user.id } });
    const isAdmin = ['ACADEMIC_ADMIN', 'SUPER_ADMIN'].includes(user.role);

    const courses = await prisma.course.findMany({
      where: isAdmin ? {} : { OR: [{ instructorId: teacher?.id ?? 'none' }, { creatorId: user.id }] },
      include: {
        subject: { select: { name: true } },
        modules: {
          orderBy: { number: 'asc' },
          include: {
            lessons: {
              orderBy: { number: 'asc' },
              include: { resources: true },
            },
          },
        },
        _count: { select: { enrolments: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ courses });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to load teacher courses' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requirePermission('teacher:portal');
    const body = await readBody(request);

    if (body?.action === 'CREATE_MODULE') {
      const parsed = createModuleSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: 'Invalid module payload' }, { status: 400 });

      const own = await prisma.course.count({ where: { AND: [{ id: parsed.data.courseId }, ownCourseWhere(user)] } });
      if (!own) return NextResponse.json({ error: 'You can only edit your own courses' }, { status: 403 });

      // Highest number + 1: a plain count would collide after a module is deleted.
      const last = await prisma.courseModule.aggregate({ where: { courseId: parsed.data.courseId }, _max: { number: true } });
      const nextNumber = (last._max.number ?? 0) + 1;
      const mod = await prisma.courseModule.create({
        data: {
          courseId: parsed.data.courseId,
          title: parsed.data.title,
          description: parsed.data.description || null,
          number: nextNumber,
        },
      });
      return NextResponse.json({ module: mod }, { status: 201 });
    }

    if (body?.action === 'CREATE_LESSON') {
      const parsed = createLessonSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: 'Invalid lesson payload' }, { status: 400 });

      const own = await prisma.courseModule.count({ where: { id: parsed.data.moduleId, course: ownCourseWhere(user) } });
      if (!own) return NextResponse.json({ error: 'You can only edit your own courses' }, { status: 403 });

      const last = await prisma.lesson.aggregate({ where: { moduleId: parsed.data.moduleId }, _max: { number: true } });
      const nextNumber = (last._max.number ?? 0) + 1;
      const slug = `${nextNumber}-${parsed.data.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')}`;

      const lesson = await prisma.lesson.create({
        data: {
          moduleId: parsed.data.moduleId,
          title: parsed.data.title,
          slug,
          number: nextNumber,
          content: parsed.data.content || null,
          videoUrl: parsed.data.videoUrl || null,
          duration: parsed.data.duration ?? 30,
          isFree: parsed.data.isFree,
          isPublished: parsed.data.isPublished,
          ...(parsed.data.resourceUrl
            ? {
                resources: {
                  create: {
                    title: parsed.data.resourceTitle || `${parsed.data.title} — Study Notes`,
                    fileUrl: parsed.data.resourceUrl,
                    fileType: 'PDF',
                  },
                },
              }
            : {}),
        },
        include: { resources: true },
      });

      return NextResponse.json({ lesson }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    console.error('Teacher courses POST error:', err);
    return NextResponse.json({ error: 'Failed to update course content' }, { status: 500 });
  }
}
