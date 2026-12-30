import { NextRequest, NextResponse } from 'next/server';
import type { Prisma, User } from '@prisma/client';
import { z } from 'zod';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import type { ChapterMarks } from '@/lib/deskTypes';
import { childrenOf } from '@/lib/groups';
import { getRecord, listRecords, putRecord } from '@/lib/store';
import { isTeachingAdmin, ownStudentWhere } from '@/lib/teacherAccess';
import { allow, isTeacher, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const schema = z.object({ chapterId: z.string().min(1), status: z.enum(['', 'LEARNED', 'REVISED']), classId: z.string().optional() });

/** A class's subjects; every subject with chapters if none are linked to the class. */
async function subjectsOf(classId: string) {
  const load = (where: Prisma.SubjectWhereInput) => prisma.subject.findMany({
    where: { isActive: true, chapters: { some: { isActive: true } }, ...where },
    orderBy: { sortOrder: 'asc' },
    select: { id: true, name: true, chapters: { where: { isActive: true }, orderBy: { number: 'asc' }, select: { id: true, name: true } } },
  });
  const linked = await load({ classes: { some: { classId } } });
  return linked.length ? linked : load({});
}

/** The classes a teacher has students in; every class for an academic admin. */
async function teachingClasses(user: User) {
  return prisma.class.findMany({
    where: { isActive: true, ...(isTeachingAdmin(user.role) ? {} : { students: { some: ownStudentWhere(user) } }) },
    orderBy: { sortOrder: 'asc' }, select: { id: true, name: true },
  });
}

async function studentView(userId: string, name: string) {
  const profile = await prisma.studentProfile.findUnique({ where: { userId }, select: { classId: true } });
  if (!profile?.classId) return { id: userId, name, subjects: [], marks: {}, taught: [] };
  const [subjects, marks, taught] = await Promise.all([
    subjectsOf(profile.classId),
    getRecord<ChapterMarks>('syllabus', userId),
    getRecord<string[]>('taught', profile.classId),
  ]);
  return { id: userId, name, subjects, marks: marks ?? {}, taught: taught ?? [] };
}

export async function GET() {
  try {
    const user = await signedIn();
    if (user.role === 'STUDENT') return NextResponse.json({ mode: 'student', students: [await studentView(user.id, 'You')] });
    if (user.role === 'PARENT') {
      const students = await Promise.all((await childrenOf(user.id)).map((c) => studentView(c.id, c.name)));
      return NextResponse.json({ mode: 'parent', students });
    }
    allow(isTeacher(user));
    const classes = await Promise.all((await teachingClasses(user)).map(async (c) => {
      const [subjects, taught, students] = await Promise.all([
        subjectsOf(c.id),
        getRecord<string[]>('taught', c.id),
        prisma.studentProfile.findMany({ where: { AND: [{ classId: c.id }, ownStudentWhere(user)] }, select: { userId: true } }),
      ]);
      const ids = new Set(students.map((s) => s.userId));
      const marks = (await Promise.all(Array.from(ids, (id) => getRecord<ChapterMarks>('syllabus', id)))).filter(Boolean) as ChapterMarks[];
      const learned: Record<string, number> = {};
      for (const m of marks) for (const chapterId of Object.keys(m)) learned[chapterId] = (learned[chapterId] ?? 0) + 1;
      return { ...c, subjects, taught: taught ?? [], learned, students: ids.size };
    }));
    return NextResponse.json({ mode: 'teacher', classes });
  } catch (error) {
    return apiError(error, 'Failed to load the syllabus');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    const { chapterId, status, classId } = parsed.data;
    if (!(await prisma.chapter.count({ where: { id: chapterId } }))) return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });

    if (user.role === 'STUDENT') {
      const marks = (await getRecord<ChapterMarks>('syllabus', user.id)) ?? {};
      if (status) marks[chapterId] = status;
      else delete marks[chapterId];
      await putRecord('syllabus', user.id, marks);
    } else {
      allow(isTeacher(user) && (await teachingClasses(user)).some((c) => c.id === classId));
      const taught = new Set((await getRecord<string[]>('taught', classId!)) ?? []);
      if (status) taught.add(chapterId);
      else taught.delete(chapterId);
      await putRecord('taught', classId!, Array.from(taught));
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to save');
  }
}
