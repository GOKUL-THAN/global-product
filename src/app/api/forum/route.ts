import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, readBody } from '@/lib/apiAuth';
import type { Post } from '@/lib/deskTypes';
import { groupsFor } from '@/lib/groups';
import { checkRateLimit } from '@/lib/rateLimit';
import { addRecord, getRecord, listRecords, newId, putRecord, removeRecord } from '@/lib/store';
import { isTeachingAdmin } from '@/lib/teacherAccess';
import { allow, fullName, isTeacher, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const schema = z.union([
  z.object({ action: z.literal('POST'), group: z.string().max(80), title: z.string().trim().min(3).max(150), body: z.string().trim().min(3).max(2000) }),
  z.object({ action: z.literal('REPLY'), id: z.string().min(1), body: z.string().trim().min(2).max(2000) }),
  z.object({ action: z.literal('DELETE'), id: z.string().min(1) }),
  z.object({ action: z.literal('DELETE_REPLY'), id: z.string().min(1), index: z.number().int().min(0) }),
]);

export async function GET() {
  try {
    const user = await signedIn();
    allow(user.role === 'STUDENT' || isTeacher(user));
    const [groups, posts] = await Promise.all([groupsFor(user), listRecords<Post>('post')]);
    const mine = new Set(groups.map((g) => g.id));
    const admin = isTeachingAdmin(user.role);
    return NextResponse.json({
      groups, moderator: isTeacher(user),
      posts: posts.filter((p) => admin || mine.has(p.group)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100)
        .map((p) => ({ ...p, canDelete: isTeacher(user) || p.authorId === user.id })),
    });
  } catch (error) {
    return apiError(error, 'Failed to load the forum');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    allow(user.role === 'STUDENT' || isTeacher(user));
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Write a title and a message' }, { status: 400 });
    const data = parsed.data;
    if (!checkRateLimit(`forum:${user.id}`, 20, 10 * 60 * 1000).allowed) return NextResponse.json({ error: 'Too many posts. Please wait a few minutes.' }, { status: 429 });
    const groups = await groupsFor(user);
    const staff = isTeacher(user);
    const at = new Date().toISOString();

    if (data.action === 'POST') {
      const group = groups.find((g) => g.id === data.group);
      allow(Boolean(group));
      const id = newId();
      await addRecord('post', id, { id, group: group!.id, groupName: group!.name, authorId: user.id, authorName: fullName(user), staff, title: data.title, body: data.body, replies: [], createdAt: at });
      return NextResponse.json({ ok: true }, { status: 201 });
    }

    const post = await getRecord<Post>('post', data.id);
    allow(Boolean(post) && (isTeachingAdmin(user.role) || groups.some((g) => g.id === post!.group)));
    if (data.action === 'REPLY') {
      post!.replies.push({ authorName: fullName(user), staff, body: data.body, at });
      await putRecord('post', post!.id, post!);
    } else if (data.action === 'DELETE_REPLY') {
      allow(staff);
      post!.replies.splice(data.index, 1);
      await putRecord('post', post!.id, post!);
    } else {
      allow(staff || post!.authorId === user.id);
      await removeRecord('post', post!.id);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to save');
  }
}
