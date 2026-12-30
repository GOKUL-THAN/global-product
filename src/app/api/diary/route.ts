import { NextRequest, NextResponse } from 'next/server';
import type { User } from '@prisma/client';
import { z } from 'zod';
import { apiError, readBody } from '@/lib/apiAuth';
import type { DiaryEntry } from '@/lib/deskTypes';
import { addRecord, getRecord, listRecords, newId, removeRecord } from '@/lib/store';
import { groupsFor } from '@/lib/groups';
import { isTeachingAdmin } from '@/lib/teacherAccess';
import { allow, fullName, isTeacher, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const schema = z.object({
  group: z.string().regex(/^(course|batch):[a-z0-9_-]+$/i),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  topic: z.string().trim().min(2).max(200),
  homework: z.string().trim().max(1000),
});

export async function GET() {
  try {
    const user = await signedIn();
    allow(user.role === 'STUDENT' || user.role === 'PARENT' || isTeacher(user));
    const [groups, all] = await Promise.all([groupsFor(user), listRecords<DiaryEntry>('diary')]);
    const visible = new Set(groups.map((g) => g.id));
    const entries = all.filter((e) => isTeachingAdmin(user.role) || visible.has(e.group))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).slice(0, 200)
      .map((e) => ({ ...e, canDelete: isTeachingAdmin(user.role) || e.teacherId === user.id }));
    return NextResponse.json({ entries, groups: isTeacher(user) ? groups : [], canWrite: isTeacher(user) });
  } catch (error) {
    return apiError(error, 'Failed to load the class diary');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    allow(isTeacher(user));
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Choose a class, a date and what was taught' }, { status: 400 });
    const group = (await groupsFor(user)).find((g) => g.id === parsed.data.group);
    allow(Boolean(group));
    const id = newId();
    await addRecord('diary', id, { id, teacherId: user.id, teacherName: fullName(user), groupName: group!.name, createdAt: new Date().toISOString(), ...parsed.data });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to save the entry');
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await signedIn();
    const id = String((await readBody(request)).id ?? '');
    const entry = await getRecord<DiaryEntry>('diary', id);
    allow(Boolean(entry) && (isTeachingAdmin(user.role) || entry!.teacherId === user.id));
    await removeRecord('diary', id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to delete the entry');
  }
}
