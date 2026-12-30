import type { Prisma } from '@prisma/client';
import prisma from './db';
import { formatDate } from './dates';
import { studentTestWhere } from './testAccess';
import { blockedAssignmentIds } from './studentAccess';

/**
 * The next two weeks, put together from what staff already enter: batch timetables, holidays, live
 * classes, assignment due dates and test closing times.
 */
export const SCHEDULE_DAYS = 14;

export type EventKind = 'class' | 'live' | 'assignment' | 'test' | 'holiday';
export interface ScheduleEvent { day: string; time: string; kind: EventKind; title: string; detail: string }
export type ScheduleScope = { role: 'student'; userId: string } | { role: 'teacher'; userId: string } | { role: 'academy' };

const ZONE = 'Asia/Kolkata';
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: ZONE });
const clock = (d: Date) => d.toLocaleTimeString('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });

/** Calendar days from today, as YYYY-MM-DD in India. */
export function upcomingDays(now = new Date(), count = SCHEDULE_DAYS): string[] {
  return Array.from({ length: count }, (_, i) => dayKey(new Date(now.getTime() + i * 24 * 60 * 60 * 1000)));
}

/** 1 = Monday … 7 = Sunday, as timetable slots store it. */
export const weekdayOf = (day: string) => ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

export async function getSchedule(scope: ScheduleScope, now = new Date()): Promise<ScheduleEvent[]> {
  const days = upcomingDays(now);
  const from = new Date(`${days[0]}T00:00:00+05:30`);
  const to = new Date(`${days[days.length - 1]}T23:59:59+05:30`);
  const within = { gte: from, lte: to };

  let batchWhere: Prisma.BatchWhereInput = {};
  let slotWhere: Prisma.TimetableSlotWhereInput = {};
  let liveWhere: Prisma.LiveSessionWhereInput = {};
  let assignmentWhere: Prisma.AssignmentWhereInput = {};
  let testWhere: Prisma.TestWhereInput = {};

  if (scope.role === 'student') {
    const enrolled = await prisma.enrolment.findMany({ where: { userId: scope.userId }, select: { courseId: true } });
    const courses = { OR: [{ courseId: null }, { courseId: { in: enrolled.map((e) => e.courseId) } }] };
    batchWhere = { students: { some: { status: 'ACTIVE', student: { userId: scope.userId } } } };
    liveWhere = courses;
    assignmentWhere = { ...courses, id: { notIn: await blockedAssignmentIds(scope.userId) } };
    testWhere = await studentTestWhere(scope.userId);
  } else if (scope.role === 'teacher') {
    const mine = { userId: scope.userId };
    // A slot may name its own teacher; otherwise it belongs to the batch's teacher.
    slotWhere = { OR: [{ teacher: mine }, { teacherId: null, batch: { teacher: mine } }] };
    liveWhere = { instructor: mine };
    assignmentWhere = { teacher: mine };
    testWhere = { course: { OR: [{ creatorId: scope.userId }, { instructor: mine }] } };
  }

  const [slots, holidays, live, assignments, tests] = await Promise.all([
    prisma.timetableSlot.findMany({
      where: { ...slotWhere, batch: { ...batchWhere, status: { in: ['ACTIVE', 'UPCOMING'] } } },
      include: { batch: { select: { name: true, branchId: true, startDate: true, endDate: true } }, classroom: { select: { name: true } } },
    }),
    prisma.holiday.findMany({ where: { date: { gte: new Date(`${days[0]}T00:00:00Z`), lte: new Date(`${days[days.length - 1]}T00:00:00Z`) } }, include: { branch: { select: { name: true } } } }),
    prisma.liveSession.findMany({ where: { AND: [liveWhere], startTime: within, status: { not: 'CANCELLED' } } }),
    prisma.assignment.findMany({ where: { AND: [assignmentWhere], isPublished: true, dueDate: within }, select: { title: true, dueDate: true } }),
    prisma.test.findMany({ where: { AND: [testWhere, { isPublished: true, availableUntil: within }] }, select: { title: true, availableUntil: true, durationMinutes: true } }),
  ]);

  const events: ScheduleEvent[] = [];
  for (const day of days) {
    const off = holidays.filter((h) => h.date.toISOString().slice(0, 10) === day);
    for (const h of off) events.push({ day, time: '', kind: 'holiday', title: h.title, detail: [h.branch?.name, h.description].filter(Boolean).join(' · ') });
    for (const slot of slots) {
      const { startDate, endDate, branchId } = slot.batch;
      if (slot.dayOfWeek !== weekdayOf(day)) continue;
      if (startDate && day < dayKey(startDate)) continue;
      if (endDate && day > dayKey(endDate)) continue;
      // No class on a holiday for that branch.
      if (off.some((h) => !h.branchId || h.branchId === branchId)) continue;
      events.push({ day, time: `${slot.startTime}–${slot.endTime}`, kind: 'class', title: slot.subjectName, detail: [slot.batch.name, slot.classroom?.name, slot.topic].filter(Boolean).join(' · ') });
    }
  }
  for (const s of live) events.push({ day: dayKey(s.startTime), time: `${clock(s.startTime)}–${clock(s.endTime)}`, kind: 'live', title: s.title, detail: s.provider ?? 'Live class' });
  for (const a of assignments) events.push({ day: dayKey(a.dueDate as Date), time: clock(a.dueDate as Date), kind: 'assignment', title: a.title, detail: 'Assignment due' });
  for (const t of tests) events.push({ day: dayKey(t.availableUntil as Date), time: clock(t.availableUntil as Date), kind: 'test', title: t.title, detail: `Test closes · ${t.durationMinutes} minutes` });

  return events.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
}

export const dayLabel = (day: string) => formatDate(`${day}T12:00:00+05:30`, { weekday: 'long', day: 'numeric', month: 'short' });
