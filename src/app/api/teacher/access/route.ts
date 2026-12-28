import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { User } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import prisma from '@/lib/db';
import { assignmentKey, bankKey, blockedIds, saveBlockedIds } from '@/lib/studentAccess';
import { isTeachingAdmin, ownStudentWhere } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

const schema = z.object({ blockedIds: z.array(z.string().max(60)).max(2000) });

/** Who may write one assignment (`?assignment=id`), or the signed-in teacher's question bank. */
async function load(request: NextRequest) {
  const user: User = await requireAuth(['TEACHER', 'MENTOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);
  const assignmentId = request.nextUrl.searchParams.get('assignment');
  let courseId: string | null = null;
  if (assignmentId) {
    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      select: { courseId: true, teacher: { select: { userId: true } } },
    });
    if (!assignment || (!isTeachingAdmin(user.role) && assignment.teacher.userId !== user.id)) return null;
    courseId = assignment.courseId;
  }

  const profiles = await prisma.studentProfile.findMany({
    where: {
      AND: [
        ownStudentWhere(user),
        { user: { role: 'STUDENT', status: 'ACTIVE' } },
        ...(courseId ? [{ user: { enrolments: { some: { courseId, status: { in: ['ACTIVE' as const, 'COMPLETED' as const] } } } } }] : []),
      ],
    },
    select: { user: { select: { id: true, firstName: true, lastName: true, email: true } } },
    orderBy: { user: { firstName: 'asc' } },
    take: 2000,
  });
  const students = profiles.map((p) => ({ id: p.user.id, name: `${p.user.firstName} ${p.user.lastName}`, email: p.user.email }));
  return { user, assignmentId, students, key: assignmentId ? assignmentKey(assignmentId) : bankKey(user.id) };
}

const notFound = () => NextResponse.json({ error: 'Assignment not found' }, { status: 404 });

export async function GET(request: NextRequest) {
  try {
    const found = await load(request);
    if (!found) return notFound();
    return NextResponse.json({ students: found.students, blockedIds: await blockedIds(found.key) });
  } catch (error) {
    return apiError(error, 'Failed to load student access');
  }
}

export async function PUT(request: NextRequest) {
  try {
    const found = await load(request);
    if (!found) return notFound();
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });

    // Only this teacher's own students are changed; other blocks stay.
    const mine = new Set(found.students.map((s) => s.id));
    const next = [...(await blockedIds(found.key)).filter((id) => !mine.has(id)), ...parsed.data.blockedIds.filter((id) => mine.has(id))];
    await saveBlockedIds(found.key, next);
    await recordAudit({
      request, userId: found.user.id, userRole: found.user.role, action: 'UPDATE_STUDENT_ACCESS',
      entity: found.assignmentId ? 'Assignment' : 'QuestionBank', entityId: found.assignmentId ?? found.user.id,
      next: { blocked: next.length },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to save student access');
  }
}
