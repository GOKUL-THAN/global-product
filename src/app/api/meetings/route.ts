import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { todayIST } from '@/lib/dates';
import { slotTimes, type MeetingBooking, type MeetingSlot } from '@/lib/deskTypes';
import { createNotification } from '@/lib/notifications';
import { addRecord, getRecord, listRecords, newId, removeRecord } from '@/lib/store';
import { studentContactWhere } from '@/lib/studentContacts';
import { isTeachingAdmin } from '@/lib/teacherAccess';
import { allow, fullName, isTeacher, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const slotSchema = z.object({
  action: z.literal('ADD_SLOTS'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  minutes: z.number().int().min(5).max(120),
  count: z.number().int().min(1).max(20),
  mode: z.enum(['In person', 'Online', 'Phone']),
});
const bookSchema = z.object({ action: z.literal('BOOK'), slotId: z.string().min(1), childUserId: z.string().min(1), note: z.string().trim().max(300) });
const otherSchema = z.object({ action: z.enum(['CANCEL', 'DELETE_SLOT']), slotId: z.string().min(1) });
const schema = z.union([slotSchema, bookSchema, otherSchema]);

const childrenOf = async (parentUserId: string) =>
  (await prisma.parentStudent.findMany({ where: { verified: true, parent: { userId: parentUserId } }, select: { student: { select: { userId: true, user: { select: { firstName: true, lastName: true } } } } } }))
    .map((l) => ({ id: l.student.userId, name: fullName(l.student.user) }));

/** The teachers of any of these students. */
async function teacherIdsFor(studentUserIds: string[]): Promise<Set<string>> {
  if (!studentUserIds.length) return new Set();
  const staff = await prisma.user.findMany({ where: { OR: studentUserIds.map(studentContactWhere) }, select: { id: true } });
  return new Set(staff.map((s) => s.id));
}

export async function GET() {
  try {
    const user = await signedIn();
    allow(user.role === 'PARENT' || isTeacher(user));
    const [slots, bookings, children] = await Promise.all([
      listRecords<MeetingSlot>('ptm-slot'), listRecords<MeetingBooking>('ptm-booking'),
      user.role === 'PARENT' ? childrenOf(user.id) : Promise.resolve([]),
    ]);
    const mine = user.role === 'PARENT' ? await teacherIdsFor(children.map((c) => c.id)) : null;
    const booked = new Map(bookings.map((b) => [b.slotId, b]));
    const today = todayIST();

    const visible = slots
      .filter((s) => s.date >= today)
      .filter((s) => isTeachingAdmin(user.role) || (mine ? mine.has(s.teacherId) || booked.get(s.id)?.parentId === user.id : s.teacherId === user.id))
      .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
      .map((s) => {
        const booking = booked.get(s.id);
        // Another family's booking shows only as taken.
        const own = booking && (user.role !== 'PARENT' || booking.parentId === user.id);
        return { ...s, taken: Boolean(booking), booking: own ? booking : null };
      });
    return NextResponse.json({ slots: visible, children, canOffer: isTeacher(user), canBook: user.role === 'PARENT' });
  } catch (error) {
    return apiError(error, 'Failed to load meetings');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Check the details and try again' }, { status: 400 });
    const data = parsed.data;

    if (data.action === 'ADD_SLOTS') {
      allow(isTeacher(user));
      if (data.date < todayIST()) return NextResponse.json({ error: 'Choose today or a later date' }, { status: 400 });
      for (const start of slotTimes(data.start, data.minutes, data.count)) {
        const id = newId();
        await addRecord('ptm-slot', id, { id, teacherId: user.id, teacherName: fullName(user), date: data.date, start, minutes: data.minutes, mode: data.mode });
      }
      return NextResponse.json({ ok: true }, { status: 201 });
    }

    const slot = await getRecord<MeetingSlot>('ptm-slot', data.slotId);
    if (!slot) return NextResponse.json({ error: 'That time is no longer offered' }, { status: 404 });
    const booking = await getRecord<MeetingBooking>('ptm-booking', slot.id);
    const when = `${slot.date} at ${slot.start}`;

    if (data.action === 'BOOK') {
      allow(user.role === 'PARENT');
      const child = (await childrenOf(user.id)).find((c) => c.id === data.childUserId);
      allow(Boolean(child) && (await teacherIdsFor([data.childUserId])).has(slot.teacherId));
      if (slot.date < todayIST()) return NextResponse.json({ error: 'That time has passed' }, { status: 409 });
      const free = await addRecord('ptm-booking', slot.id, { slotId: slot.id, parentId: user.id, parentName: fullName(user), childName: child!.name, note: data.note, createdAt: new Date().toISOString() });
      if (!free) return NextResponse.json({ error: 'Someone else has just taken that time' }, { status: 409 });
      await createNotification({ userId: slot.teacherId, title: 'Meeting booked', message: `${fullName(user)} (${child!.name}): ${when}`, category: 'ACADEMIC', link: '/teacher/meetings' });
      return NextResponse.json({ ok: true }, { status: 201 });
    }

    const ownsSlot = isTeachingAdmin(user.role) || slot.teacherId === user.id;
    if (data.action === 'CANCEL') allow(ownsSlot || booking?.parentId === user.id);
    else allow(ownsSlot);
    await removeRecord('ptm-booking', slot.id);
    if (data.action === 'DELETE_SLOT') await removeRecord('ptm-slot', slot.id);
    if (booking) {
      const other = booking.parentId === user.id ? { userId: slot.teacherId, link: '/teacher/meetings' } : { userId: booking.parentId, link: '/parent/meetings' };
      await createNotification({ ...other, title: 'Meeting cancelled', message: `${when} with ${slot.teacherName}`, category: 'ACADEMIC' });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to update the meeting');
  }
}
