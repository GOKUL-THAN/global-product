import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('ADD_HOLIDAY'), title: z.string().trim().min(2).max(150), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), branchId: z.string() }),
  z.object({ action: z.literal('DELETE_HOLIDAY'), id: z.string().min(1) }),
  z.object({ action: z.literal('DELETE_SLOT'), id: z.string().min(1) }),
  z.object({ action: z.literal('REMOVE_STUDENT'), id: z.string().min(1) }),
]);

export async function GET() {
  try {
    await requirePermission('tuitions:manage');
    const [holidays, branches, slots, members] = await Promise.all([
      prisma.holiday.findMany({ orderBy: { date: 'desc' }, take: 100, include: { branch: { select: { name: true } } } }),
      prisma.branch.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      prisma.timetableSlot.findMany({ orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }], include: { batch: { select: { name: true } } } }),
      prisma.batchStudent.findMany({ where: { status: 'ACTIVE' }, include: { batch: { select: { name: true } }, student: { select: { user: { select: { firstName: true, lastName: true } } } } } }),
    ]);
    return NextResponse.json({
      branches,
      holidays: holidays.map((h) => ({ id: h.id, label: `${h.date.toISOString().slice(0, 10)} · ${h.title}${h.branch ? ` (${h.branch.name})` : ''}` })),
      slots: slots.map((s) => ({ id: s.id, label: `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][s.dayOfWeek - 1]} ${s.startTime}–${s.endTime} · ${s.subjectName} · ${s.batch.name}` })),
      members: members.map((m) => ({ id: m.id, label: `${m.student.user.firstName} ${m.student.user.lastName} · ${m.batch.name}` })),
    });
  } catch (error) {
    return apiError(error, 'Failed to load timetables');
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requirePermission('tuitions:manage');
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Check the title and date' }, { status: 400 });
    const data = parsed.data;

    if (data.action === 'ADD_HOLIDAY') await prisma.holiday.create({ data: { title: data.title, date: new Date(data.date), branchId: data.branchId || null } });
    else if (data.action === 'DELETE_HOLIDAY') await prisma.holiday.deleteMany({ where: { id: data.id } });
    else if (data.action === 'DELETE_SLOT') await prisma.timetableSlot.deleteMany({ where: { id: data.id } });
    // Kept as a record; only the active place in the batch ends.
    else await prisma.batchStudent.updateMany({ where: { id: data.id }, data: { status: 'WITHDRAWN' } });

    await recordAudit({ request, userId: admin.id, userRole: admin.role, action: data.action, entity: 'Schedule', entityId: 'id' in data ? data.id : data.date });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to update the timetable');
  }
}
