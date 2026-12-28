import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { todayIST } from '@/lib/dates';
import { isTeachingAdmin, ownStudentWhere } from '@/lib/teacherAccess';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const markAttendanceSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sessionName: z.string().max(150).default('Regular Session'),
  batchId: z.string().optional().nullable(),
  mode: z.enum(['ONLINE', 'OFFLINE']).default('OFFLINE'),
  records: z
    .array(
      z.object({
        studentId: z.string().min(1),
        status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
        notes: z.string().max(300).optional(),
      })
    )
    .min(1),
});

export async function GET() {
  try {
    const user = await requirePermission('attendance:mark');
    const scope = ownStudentWhere(user);

    const [students, recentRecords, batches] = await Promise.all([
      prisma.studentProfile.findMany({
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
          batchStudents: { where: { status: 'ACTIVE' }, select: { batchId: true } },
        },
        where: { AND: [scope, { user: { status: 'ACTIVE' } }] },
        orderBy: { user: { firstName: 'asc' } },
        take: 500,
      }),
      prisma.attendanceRecord.findMany({
        where: isTeachingAdmin(user.role) ? {} : { OR: [{ markedById: user.id }, { student: scope }] },
        include: {
          student: {
            include: { user: { select: { firstName: true, lastName: true } } },
          },
          batch: { select: { name: true } },
        },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 100,
      }),
      prisma.batch.findMany({
        where: { status: 'ACTIVE', ...(isTeachingAdmin(user.role) ? {} : { teacher: { userId: user.id } }) },
        select: { id: true, name: true, code: true, mode: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    return NextResponse.json({ students, recentRecords, batches });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to load attendance' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const marker = await requirePermission('attendance:mark');
    const body = await readBody(request);
    const parsed = markAttendanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid attendance payload' }, { status: 400 });
    }

    if (parsed.data.date > todayIST()) {
      return NextResponse.json({ error: 'Attendance cannot be marked for a future date' }, { status: 400 });
    }

    if (!isTeachingAdmin(marker.role)) {
      const ids = Array.from(new Set(parsed.data.records.map((rec) => rec.studentId)));
      const mine = await prisma.studentProfile.count({ where: { AND: [ownStudentWhere(marker), { id: { in: ids } }] } });
      if (mine !== ids.length) {
        return NextResponse.json({ error: 'You can only mark students in your own courses or batches' }, { status: 403 });
      }
      if (parsed.data.batchId && !(await prisma.batch.count({ where: { id: parsed.data.batchId, teacher: { userId: marker.id } } }))) {
        return NextResponse.json({ error: 'That batch is not yours' }, { status: 403 });
      }
    }

    const attendanceDate = new Date(parsed.data.date);
    const results = [];

    // Remember who was already absent, so saving the register again does not alert parents twice.
    const alreadyAbsent = new Set(
      (
        await prisma.attendanceRecord.findMany({
          where: { date: attendanceDate, sessionName: parsed.data.sessionName, status: 'ABSENT' },
          select: { studentId: true },
        })
      ).map((row) => row.studentId)
    );

    for (const rec of parsed.data.records) {
      const saved = await prisma.attendanceRecord.upsert({
        where: {
          studentId_date_sessionName: {
            studentId: rec.studentId,
            date: attendanceDate,
            sessionName: parsed.data.sessionName,
          },
        },
        create: {
          studentId: rec.studentId,
          batchId: parsed.data.batchId || null,
          date: attendanceDate,
          sessionName: parsed.data.sessionName,
          mode: parsed.data.mode,
          status: rec.status,
          markedById: marker.id,
          notes: rec.notes || null,
        },
        update: {
          status: rec.status,
          mode: parsed.data.mode,
          batchId: parsed.data.batchId || null,
          markedById: marker.id,
          notes: rec.notes || null,
        },
        include: {
          student: {
            include: {
              parentLinks: {
                where: { verified: true },
                include: { parent: { select: { userId: true } } },
              },
            },
          },
        },
      });
      results.push(saved);

      if (rec.status === 'ABSENT' && !alreadyAbsent.has(rec.studentId)) {
        for (const link of saved.student.parentLinks) {
          await createNotification({
            userId: link.parent.userId,
            title: 'Attendance Alert',
            message: `Your child was marked ABSENT for ${parsed.data.sessionName} (${parsed.data.mode}) on ${parsed.data.date}.`,
            type: 'WARNING',
            category: 'ACADEMIC',
            link: '/parent/attendance',
          });
        }
      }
    }

    const tally: Record<string, number> = {};
    for (const rec of parsed.data.records) tally[rec.status] = (tally[rec.status] ?? 0) + 1;
    await recordAudit({
      request, userId: marker.id, userRole: marker.role, action: 'MARK_ATTENDANCE', entity: 'AttendanceRecord',
      entityId: parsed.data.batchId ?? null,
      next: { date: parsed.data.date, sessionName: parsed.data.sessionName, mode: parsed.data.mode, students: results.length, summary: tally },
    });

    return NextResponse.json({ count: results.length }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    console.error('Mark attendance error:', err);
    return NextResponse.json({ error: 'Failed to mark attendance' }, { status: 500 });
  }
}
