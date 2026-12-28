import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const progressSchema = z.object({
  lessonId: z.string().min(1),
  completed: z.boolean().default(true),
  progress: z.number().min(0).max(100).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await readBody(request);
    const parsed = progressSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid progress payload' }, { status: 400 });
    }

    const { lessonId, completed, progress } = parsed.data;

    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        module: {
          include: {
            course: {
              select: {
                id: true,
                title: true,
                slug: true,
                certificateEnabled: true,
              },
            },
          },
        },
      },
    });

    if (!lesson) {
      return NextResponse.json({ error: 'Lesson not found' }, { status: 404 });
    }

    const course = lesson.module.course;
    const enrolment = await prisma.enrolment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId: course.id } },
    });

    if (!enrolment && !lesson.isFree) {
      return NextResponse.json({ error: 'Enrolment required to track lesson progress' }, { status: 403 });
    }

    const lessonProgress = await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId: user.id, lessonId } },
      create: {
        userId: user.id,
        lessonId,
        completed,
        progress: completed ? 100 : (progress ?? 50),
        completedAt: completed ? new Date() : null,
      },
      update: {
        completed,
        progress: completed ? 100 : (progress ?? 50),
        lastAccess: new Date(),
        completedAt: completed ? new Date() : null,
      },
    });

    let courseProgress = enrolment?.progress ?? 0;
    let certificateIssued = false;

    if (enrolment) {
      const totalPublishedLessons = await prisma.lesson.count({
        where: { module: { courseId: course.id }, isPublished: true },
      });

      const completedLessons = await prisma.lessonProgress.count({
        where: {
          userId: user.id,
          completed: true,
          lesson: { module: { courseId: course.id }, isPublished: true },
        },
      });

      courseProgress =
        totalPublishedLessons > 0
          ? Math.min(100, Math.round((completedLessons / totalPublishedLessons) * 100))
          : 100;

      const isCompleted = courseProgress >= 100;

      await prisma.enrolment.update({
        where: { id: enrolment.id },
        data: {
          progress: courseProgress,
          status: isCompleted ? 'COMPLETED' : 'ACTIVE',
          completedAt: isCompleted ? (enrolment.completedAt ?? new Date()) : null,
        },
      });

      if (isCompleted && course.certificateEnabled) {
        const existingCert = await prisma.certificate.findFirst({
          where: { userId: user.id, courseId: course.id },
        });
        if (!existingCert) {
          await prisma.certificate.create({
            data: {
              userId: user.id,
              courseId: course.id,
              title: `Certificate of Completion — ${course.title}`,
            },
          });
          certificateIssued = true;
          await createNotification({
            userId: user.id,
            title: `Course Completed: ${course.title}`,
            message: 'Congratulations! Your completion certificate is now available in the Student Portal.',
            type: 'SUCCESS',
            category: 'ACADEMIC',
            link: '/student/certificates',
          });
        }
      }
    }

    return NextResponse.json({
      lessonProgress,
      courseProgress,
      certificateIssued,
    });
  } catch (error) {
    console.error('Update lesson progress error:', error);
    return NextResponse.json({ error: 'Failed to update progress' }, { status: 500 });
  }
}
