import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { attachmentsFor, submissionPrefix } from '@/lib/assignmentFiles';
import { z } from 'zod';
import { blockedAssignmentIds } from '@/lib/studentAccess';
import { recordAudit } from '@/lib/audit';
import { httpUrl } from '@/lib/fields';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const submitAssignmentSchema = z.object({
  assignmentId: z.string().min(1),
  content: z.string().trim().min(1, 'Submission content is required').max(10000),
  // A web link, or a file uploaded here.
  fileUrl: httpUrl.or(z.string().regex(/^\/api\/files\/[a-z0-9]+$/)).optional().or(z.literal('')),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const enrolments = await prisma.enrolment.findMany({
      where: { userId: user.id },
      select: { courseId: true },
    });
    const courseIds = enrolments.map((e) => e.courseId);

    const assignments = await prisma.assignment.findMany({
      where: {
        isPublished: true,
        id: { notIn: await blockedAssignmentIds(user.id) },
        OR: [
          ...(courseIds.length > 0 ? [{ courseId: { in: courseIds } }] : []),
          { courseId: null },
        ],
      },
      include: {
        teacher: {
          include: { user: { select: { firstName: true, lastName: true } } },
        },
        submissions: {
          where: { userId: user.id },
        },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
    });

    const files = await attachmentsFor(assignments.map((a) => a.id));
    return NextResponse.json({ assignments: assignments.map((a) => ({ ...a, attachments: files.get(a.id) ?? [] })) });
  } catch (error) {
    console.error('Student assignments GET error:', error);
    return NextResponse.json({ error: 'Failed to load assignments' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await readBody(request);
    const parsed = submitAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const assignment = await prisma.assignment.findUnique({
      where: { id: parsed.data.assignmentId },
    });
    if (!assignment || !assignment.isPublished) {
      return NextResponse.json({ error: 'Assignment not found' }, { status: 404 });
    }

    if ((await blockedAssignmentIds(user.id)).includes(assignment.id)) {
      return NextResponse.json({ error: 'Your teacher has not allowed you to write this assignment' }, { status: 403 });
    }

    if (assignment.dueDate && !assignment.allowLate && new Date() > assignment.dueDate) {
      return NextResponse.json({ error: 'Submission deadline has passed' }, { status: 400 });
    }

    if (assignment.courseId) {
      const enrolled = await prisma.enrolment.findUnique({
        where: { userId_courseId: { userId: user.id, courseId: assignment.courseId } },
        select: { id: true },
      });
      if (!enrolled) return NextResponse.json({ error: 'You are not enrolled in this course' }, { status: 403 });
    }

    const previous = await prisma.assignmentSubmission.findUnique({
      where: { assignmentId_userId: { assignmentId: assignment.id, userId: user.id } },
      select: { status: true },
    });
    if (previous?.status === 'GRADED') {
      return NextResponse.json({ error: 'This assignment has already been graded' }, { status: 400 });
    }

    // An uploaded file must be the student's own.
    const uploaded = parsed.data.fileUrl?.startsWith('/api/files/') ? parsed.data.fileUrl.slice('/api/files/'.length) : null;
    if (uploaded && !(await prisma.uploadedAsset.count({ where: { id: uploaded, filename: { startsWith: `${submissionPrefix(user.id)}~` } } }))) {
      return NextResponse.json({ error: 'That file is not yours. Upload it again.' }, { status: 403 });
    }

    const submission = await prisma.assignmentSubmission.upsert({
      where: {
        assignmentId_userId: { assignmentId: assignment.id, userId: user.id },
      },
      create: {
        assignmentId: assignment.id,
        userId: user.id,
        content: parsed.data.content,
        fileUrl: parsed.data.fileUrl || null,
        status: 'SUBMITTED',
      },
      update: {
        content: parsed.data.content,
        fileUrl: parsed.data.fileUrl || null,
        submittedAt: new Date(),
        status: 'SUBMITTED',
      },
    });

    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'SUBMIT_ASSIGNMENT', entity: 'AssignmentSubmission', entityId: submission.id,
      metadata: { assignmentId: assignment.id },
    });

    return NextResponse.json({ submission }, { status: 201 });
  } catch (error) {
    console.error('Assignment submit error:', error);
    return NextResponse.json({ error: 'Failed to submit assignment' }, { status: 500 });
  }
}
