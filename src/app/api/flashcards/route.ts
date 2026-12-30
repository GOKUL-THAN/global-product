import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, readBody } from '@/lib/apiAuth';
import { parseCards, type Deck } from '@/lib/deskTypes';
import { groupsFor } from '@/lib/groups';
import { addRecord, getRecord, listRecords, newId, removeRecord } from '@/lib/store';
import { isTeachingAdmin } from '@/lib/teacherAccess';
import { allow, fullName, isTeacher, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const schema = z.object({ title: z.string().trim().min(2).max(120), group: z.string().max(80), cards: z.string().max(20000) });

export async function GET() {
  try {
    const user = await signedIn();
    allow(user.role === 'STUDENT' || isTeacher(user));
    const [groups, decks] = await Promise.all([groupsFor(user), listRecords<Deck>('deck')]);
    const mine = new Set(groups.map((g) => g.id));
    return NextResponse.json({
      groups, isStudent: user.role === 'STUDENT',
      decks: decks.filter((d) => isTeachingAdmin(user.role) || d.ownerId === user.id || mine.has(d.group))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((d) => ({ ...d, canDelete: isTeachingAdmin(user.role) || d.ownerId === user.id })),
    });
  } catch (error) {
    return apiError(error, 'Failed to load flashcards');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    allow(user.role === 'STUDENT' || isTeacher(user));
    const parsed = schema.safeParse(await readBody(request));
    const cards = parsed.success ? parseCards(parsed.data.cards).slice(0, 200) : [];
    if (!parsed.success || !cards.length) return NextResponse.json({ error: 'Give a title and at least one card written as: question | answer' }, { status: 400 });

    // A student's own deck stays private to them.
    let group = { id: '', name: 'My cards' };
    if (user.role !== 'STUDENT') {
      const found = (await groupsFor(user)).find((g) => g.id === parsed.data.group);
      allow(Boolean(found));
      group = found!;
    }
    const id = newId();
    await addRecord('deck', id, { id, title: parsed.data.title, group: group.id, groupName: group.name, ownerId: user.id, ownerName: fullName(user), cards, createdAt: new Date().toISOString() });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to save the deck');
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await signedIn();
    const id = String((await readBody(request)).id ?? '');
    const deck = await getRecord<Deck>('deck', id);
    allow(Boolean(deck) && (isTeachingAdmin(user.role) || deck!.ownerId === user.id));
    await removeRecord('deck', id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to delete the deck');
  }
}
