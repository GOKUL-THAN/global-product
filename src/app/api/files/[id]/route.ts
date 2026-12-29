import { NextRequest, NextResponse } from 'next/server';
import type { User } from '@prisma/client';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { fileResponse } from '@/lib/files';
import { fileUrlFor } from '@/lib/assignmentFiles';
import { blockedAssignmentIds } from '@/lib/studentAccess';
import { isTeachingAdmin } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

async function mayOpen(user: User, prefix: string, url: string): Promise<boolean> {
  if (isTeachingAdmin(user.role)) return true;
  if (prefix.startsWith('resource-')) {
    // Library files: staff always, students while the material is shown to them.
    if (user.role === 'TEACHER' || user.role === 'MENTOR') return true;
    return user.role === 'STUDENT' && (await prisma.resource.count({ where: { fileUrl: url, isPublished: true } })) > 0;
  }
  if (prefix.startsWith('assignment-')) {
    const assignment = await prisma.assignment.findUnique({
      where: { id: prefix.slice('assignment-'.length) },
      select: { id: true, courseId: true, isPublished: true, teacher: { select: { userId: true } } },
    });
    if (!assignment) return false;
    if (assignment.teacher.userId === user.id) return true;
    if (user.role !== 'STUDENT' || !assignment.isPublished) return false;
    if ((await blockedAssignmentIds(user.id)).includes(assignment.id)) return false;
    return (
      !assignment.courseId ||
      (await prisma.enrolment.count({ where: { userId: user.id, courseId: assignment.courseId } })) > 0
    );
  }
  // A student's own work, or work handed in to this teacher.
  if (prefix === `submission-${user.id}`) return true;
  return (await prisma.assignmentSubmission.count({ where: { fileUrl: url, assignment: { teacher: { userId: user.id } } } })) > 0;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const asset = await prisma.uploadedAsset.findUnique({ where: { id } });
  const prefix = asset?.filename.split('~')[0] ?? '';
  if (!asset || !/^(assignment|submission|resource)-/.test(prefix)) return NextResponse.json({ error: 'File not found' }, { status: 404 });
  if (!(await mayOpen(user, prefix, fileUrlFor(id)))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return fileResponse(asset);
}
