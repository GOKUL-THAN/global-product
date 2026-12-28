import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { attachmentsFor } from '@/lib/assignmentFiles';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { isTeachingAdmin, ownCourseWhere } from '@/lib/teacherAccess';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const createAssignmentSchema = z.object({
  title: z.string().trim().min(3).max(200),
  instructions: z.string().max(10000).optional(),
  courseId: z.string().optional().nullable(),
  subjectName: z.string().max(100).optional(),
  chapterName: z.string().max(150).optional(),
  totalMarks: z.number().min(1).max(1000).default(20),
  dueDate: z.string().optional().nullable(),
  isPublished: z.boolean().default(true),
  allowLate: z.boolean().default(true),
});

const gradeSchema = z.object({
  submissionId: z.string().min(1),
  marks: z.number().min(0),
  feedback: z.string().max(2000).optional(),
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

    const assignments = await prisma.assignment.findMany({
      where: isAdmin ? {} : { teacherId: teacher.id },
      include: {
        submissions: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
          orderBy: { submittedAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const files = await attachmentsFor(assignments.map((a) => a.id));
    return NextResponse.json({ assignments: assignments.map((a) => ({ ...a, attachments: files.get(a.id) ?? [] })) });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to load assignments' }, { status: 500 });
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
    const parsed = createAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Title needs at least 3 characters and marks must be 1 to 1000' }, { status: 400 });
    }

    if (parsed.data.courseId) {
      const own = await prisma.course.count({ where: { AND: [{ id: parsed.data.courseId }, ownCourseWhere(user)] } });
      if (!own) return NextResponse.json({ error: 'You can only set work for your own courses' }, { status: 403 });
    }

    const assignment = await prisma.assignment.create({
      data: {
        title: parsed.data.title,
        instructions: parsed.data.instructions || null,
        courseId: parsed.data.courseId || null,
        subjectName: parsed.data.subjectName || null,
        chapterName: parsed.data.chapterName || null,
        totalMarks: parsed.data.totalMarks,
        dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
        isPublished: parsed.data.isPublished,
        allowLate: parsed.data.allowLate,
        teacherId: teacher.id,
      },
    });

    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'CREATE_ASSIGNMENT', entity: 'Assignment', entityId: assignment.id,
      next: { title: assignment.title, totalMarks: assignment.totalMarks, dueDate: assignment.dueDate, isPublished: assignment.isPublished },
    });

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to create assignment' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const grader = await requirePermission('teacher:portal');
    const body = await readBody(request);
    const parsed = gradeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Validation failed' }, { status: 400 });
    }
    const before = await prisma.assignmentSubmission.findUnique({
      where: { id: parsed.data.submissionId },
      select: {
        marks: true, feedback: true, status: true,
        assignment: { select: { totalMarks: true, teacher: { select: { userId: true } } } },
      },
    });
    if (!before) return NextResponse.json({ error: 'Submission not found' }, { status: 404 });
    if (!isTeachingAdmin(grader.role) && before.assignment.teacher.userId !== grader.id) {
      return NextResponse.json({ error: 'You can only grade your own assignments' }, { status: 403 });
    }
    const max = before.assignment.totalMarks;
    if (max !== null && parsed.data.marks > max) {
      return NextResponse.json({ error: `Marks cannot be more than ${max}` }, { status: 400 });
    }

    const updated = await prisma.assignmentSubmission.update({
      where: { id: parsed.data.submissionId },
      data: {
        marks: parsed.data.marks,
        feedback: parsed.data.feedback ?? null,
        gradedAt: new Date(),
        status: 'GRADED',
      },
      include: { assignment: { select: { title: true, totalMarks: true } } },
    });

    await createNotification({
      userId: updated.userId,
      title: `Assignment Graded: ${updated.assignment.title}`,
      message: `You scored ${updated.marks}/${updated.assignment.totalMarks ?? 100}.`,
      type: 'ASSIGNMENT',
      category: 'ACADEMIC',
      link: '/student/assignments',
    });

    await recordAudit({
      request, userId: grader.id, userRole: grader.role, action: 'GRADE_ASSIGNMENT', entity: 'AssignmentSubmission', entityId: updated.id,
      previous: before, next: { marks: updated.marks, feedback: updated.feedback, status: updated.status },
      metadata: { studentId: updated.userId, assignment: updated.assignment.title },
    });

    return NextResponse.json({ submission: updated });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to grade submission' }, { status: 500 });
  }
}
