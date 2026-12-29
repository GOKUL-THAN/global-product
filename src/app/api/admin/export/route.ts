import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import { apiError } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { csvResponse, toCsv } from '@/lib/csv';
import { todayIST } from '@/lib/dates';
import { listLeave } from '@/lib/leave';
import { loadPulses } from '@/lib/pulseData';

export const dynamic = 'force-dynamic';

const day = (d: Date | null | undefined) => (d ? d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '');
const users = (roles: ('STUDENT' | 'TEACHER' | 'MENTOR' | 'PARENT')[]) =>
  prisma.user.findMany({ where: { role: { in: roles } }, orderBy: { firstName: 'asc' }, include: { detail: { select: { loginId: true } } } });
const userRows = (list: Awaited<ReturnType<typeof users>>) =>
  list.map((u) => [u.detail?.loginId, u.firstName, u.lastName, u.email, u.phone, u.role, u.status, day(u.createdAt), day(u.lastLoginAt)]);
const USER_HEADER = ['Login ID', 'First name', 'Last name', 'Email', 'Phone', 'Role', 'Status', 'Joined', 'Last sign-in'];

const REPORTS: Record<string, () => Promise<string>> = {
  students: async () => toCsv(USER_HEADER, userRows(await users(['STUDENT']))),
  teachers: async () => toCsv(USER_HEADER, userRows(await users(['TEACHER', 'MENTOR']))),
  parents: async () => toCsv(USER_HEADER, userRows(await users(['PARENT']))),
  performance: async () => toCsv(
    ['Student', 'Class', 'Board', 'Overall', 'Attendance %', 'Test average %', 'Overdue assignments'],
    (await loadPulses({}, 5000)).map((s) => [s.name, s.className, s.board, s.pulse.score, s.pulse.attendanceRate, s.pulse.testAverage, s.pulse.assignmentsOverdue]),
  ),
  attendance: async () => {
    const rows = await prisma.attendanceRecord.findMany({ orderBy: { date: 'desc' }, take: 20000, include: { student: { select: { user: { select: { firstName: true, lastName: true } } } }, batch: { select: { name: true } } } });
    return toCsv(['Date', 'Student', 'Batch', 'Session', 'Mode', 'Status'],
      rows.map((r) => [r.date.toISOString().slice(0, 10), `${r.student.user.firstName} ${r.student.user.lastName}`, r.batch?.name, r.sessionName, r.mode, r.status]));
  },
  fees: async () => {
    const rows = await prisma.feeInvoice.findMany({ orderBy: { createdAt: 'desc' }, take: 20000, include: { user: { select: { firstName: true, lastName: true, email: true } } } });
    return toCsv(['Invoice', 'Name', 'Email', 'For', 'Amount', 'Discount', 'Paid', 'Due', 'Status'],
      rows.map((i) => [i.invoiceNo, `${i.user.firstName} ${i.user.lastName}`, i.user.email, i.description, i.amountPaise / 100, i.discountPaise / 100, i.paidPaise / 100, day(i.dueDate), i.status]));
  },
  leave: async () => toCsv(['Student', 'From', 'To', 'Reason', 'Status', 'Asked by', 'Decided by'],
    (await listLeave()).map((r) => [r.studentName, r.from, r.to, r.reason, r.status, r.requestedByName, r.reviewedByName])),
};

export async function GET(request: NextRequest) {
  try {
    const type = request.nextUrl.searchParams.get('type') ?? '';
    if (!Object.hasOwn(REPORTS, type)) return NextResponse.json({ error: 'Unknown report' }, { status: 400 });
    const admin = await requirePermission(type === 'fees' ? 'payments:read' : 'monitoring:read');
    const body = await REPORTS[type]();
    await recordAudit({ request, userId: admin.id, userRole: admin.role, action: 'EXPORT_REPORT', entity: 'Report', entityId: type });
    return csvResponse(`${type}-${todayIST()}`, body);
  } catch (error) {
    return apiError(error, 'Failed to export the report');
  }
}
