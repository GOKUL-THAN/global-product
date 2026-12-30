import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import type { Remark } from '@/lib/deskTypes';
import { childrenOf } from '@/lib/groups';
import { createNotification } from '@/lib/notifications';
import { addRecord, getRecord, listRecords, newId, removeRecord } from '@/lib/store';
import { isTeachingAdmin, ownStudentWhere } from '@/lib/teacherAccess';
import { allow, fullName, isTeacher, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const schema = z.object({ studentId: z.string().min(1), kind: z.enum(['PRAISE', 'CONCERN', 'NOTE']), text: z.string().trim().min(3).max(500) });

export async function GET() {
  try {
    const user = await signedIn();
    const teacher = isTeacher(user);
    allow(teacher || user.role === 'STUDENT' || user.role === 'PARENT');
    const students = teacher
      ? (await prisma.studentProfile.findMany({ where: ownStudentWhere(user), select: { userId: true, user: { select: { firstName: true, lastName: true } } }, orderBy: { user: { firstName: 'asc' } } }))
        .map((s) => ({ id: s.userId, name: fullName(s.user) }))
      : [];
    const readable = teacher ? null : new Set(user.role === 'STUDENT' ? [user.id] : (await childrenOf(user.id)).map((c) => c.id));
    const mineToSee = new Set(students.map((s) => s.id));
    const remarks = (await listRecords<Remark>('remark'))
      .filter((r) => (readable ? readable.has(r.studentId) : isTeachingAdmin(user.role) || r.byId === user.id || mineToSee.has(r.studentId)))
      .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 300)
      .map((r) => ({ ...r, canDelete: isTeachingAdmin(user.role) || r.byId === user.id }));
    return NextResponse.json({ remarks, students, canWrite: teacher });
  } catch (error) {
    return apiError(error, 'Failed to load remarks');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    allow(isTeacher(user));
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Choose a student and write the remark' }, { status: 400 });
    const student = await prisma.studentProfile.findFirst({
      where: { AND: [{ userId: parsed.data.studentId }, ownStudentWhere(user)] },
      select: { user: { select: { firstName: true, lastName: true } }, parentLinks: { where: { verified: true }, select: { parent: { select: { userId: true } } } } },
    });
    allow(Boolean(student));
    const id = newId();
    await addRecord('remark', `${parsed.data.studentId}.${id}`, { id, studentName: fullName(student!.user), byId: user.id, byName: fullName(user), at: new Date().toISOString(), ...parsed.data });
    const people = [{ userId: parsed.data.studentId, link: '/student/remarks' }, ...student!.parentLinks.map((l) => ({ userId: l.parent.userId, link: '/parent/remarks' }))];
    await Promise.all(people.map((p) => createNotification({ ...p, title: 'New remark from a teacher', message: `${fullName(user)} wrote about ${fullName(student!.user)}`, category: 'ACADEMIC' })));
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to save the remark');
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await signedIn();
    const body = await readBody(request);
    const key = `${String(body.studentId ?? '')}.${String(body.id ?? '')}`;
    const remark = await getRecord<Remark>('remark', key);
    allow(Boolean(remark) && (isTeachingAdmin(user.role) || remark!.byId === user.id));
    await removeRecord('remark', key);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to delete the remark');
  }
}
