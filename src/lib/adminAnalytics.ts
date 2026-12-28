import prisma from './db';
import { ADMIN_PANEL_ROLES } from './rbac';
import type { Prisma } from '@prisma/client';

const DAY = 24 * 60 * 60 * 1000;
export const INACTIVE_DAYS = 30;

const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

type SeriesPoint = { label: string; value: number };

async function loginSeries(unit: 'day' | 'week' | 'month', periods: number): Promise<SeriesPoint[]> {
  const stepDays = unit === 'day' ? 1 : unit === 'week' ? 7 : 30;
  const since = daysAgo(stepDays * periods);
  const rows = await prisma.$queryRaw<{ bucket: Date; total: number }[]>`
    SELECT date_trunc(${unit}, "createdAt") AS bucket, COUNT(*)::int AS total
    FROM "AuditLog"
    WHERE action = 'LOGIN_SUCCESS' AND "createdAt" >= ${since}
    GROUP BY 1 ORDER BY 1`;
  const byKey = new Map(rows.map((r) => [r.bucket.toISOString().slice(0, 10), r.total]));
  const points: SeriesPoint[] = [];
  for (let i = periods - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * stepDays * DAY);
    const key = unit === 'day' ? d.toISOString().slice(0, 10) : '';
    let value = 0;
    if (unit === 'day') value = byKey.get(key) ?? 0;
    else {
      const start = new Date(d.getTime() - stepDays * DAY).toISOString().slice(0, 10);
      const end = d.toISOString().slice(0, 10);
      value = rows.filter((r) => { const k = r.bucket.toISOString().slice(0, 10); return k > start && k <= end; }).reduce((s, r) => s + r.total, 0);
    }
    points.push({
      label: unit === 'month'
        ? d.toLocaleDateString('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' })
        : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }),
      value,
    });
  }
  return points;
}

export async function getAdminOverview() {
  const since30 = daysAgo(30);
  const inactiveBefore = daysAgo(INACTIVE_DAYS);
  const dbStart = Date.now();

  const [
    studentStatus, teacherStatus, inactiveStudents, inactiveTeachers, lockedAccounts,
    attendanceGroups, teachersActive7d, attendanceMarkedByTeachers, assignmentsCreated30d, gradedSubmissions30d,
    assignmentTotals, submissionTotals, testTotals, attemptStatus, attemptScores,
    recentAdminActivity, failedLogins24h, lockouts7d, pendingApprovals, activeSessions,
    daily, weekly, monthly,
  ] = await Promise.all([
    prisma.user.groupBy({ by: ['status'], where: { role: 'STUDENT' }, _count: true }),
    prisma.user.groupBy({ by: ['status'], where: { role: { in: ['TEACHER', 'MENTOR'] } }, _count: true }),
    prisma.user.count({ where: { role: 'STUDENT', status: 'ACTIVE', OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: inactiveBefore } }] } }),
    prisma.user.count({ where: { role: { in: ['TEACHER', 'MENTOR'] }, status: 'ACTIVE', OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: inactiveBefore } }] } }),
    prisma.user.count({ where: { lockedUntil: { gt: new Date() } } }),
    prisma.attendanceRecord.groupBy({ by: ['status'], where: { date: { gte: since30 } }, _count: true }),
    prisma.user.count({ where: { role: { in: ['TEACHER', 'MENTOR'] }, lastLoginAt: { gte: daysAgo(7) } } }),
    prisma.attendanceRecord.count({ where: { createdAt: { gte: since30 } } }),
    prisma.assignment.count({ where: { createdAt: { gte: since30 } } }),
    prisma.assignmentSubmission.count({ where: { gradedAt: { gte: since30 } } }),
    prisma.assignment.groupBy({ by: ['isPublished'], _count: true }),
    prisma.assignmentSubmission.groupBy({ by: ['status'], _count: true }),
    prisma.test.count(),
    prisma.testAttempt.groupBy({ by: ['status'], _count: true }),
    prisma.testAttempt.findMany({ where: { percentage: { not: null } }, select: { percentage: true }, orderBy: { createdAt: 'desc' }, take: 2000 }),
    prisma.auditLog.findMany({
      where: { userRole: { in: ADMIN_PANEL_ROLES as string[] }, NOT: { action: { in: ['LOGIN_SUCCESS', 'LOGOUT'] } } },
      orderBy: { createdAt: 'desc' }, take: 8,
      include: { user: { select: { firstName: true, lastName: true } } },
    }),
    prisma.auditLog.count({ where: { action: 'LOGIN_FAILED', createdAt: { gte: daysAgo(1) } } }),
    prisma.auditLog.count({ where: { action: 'ACCOUNT_LOCKED', createdAt: { gte: daysAgo(7) } } }),
    prisma.changeRequest.count({ where: { status: 'PENDING' } }),
    prisma.session.count({ where: { expiresAt: { gt: new Date() } } }),
    loginSeries('day', 14), loginSeries('week', 8), loginSeries('month', 6),
  ]);
  const dbLatencyMs = Date.now() - dbStart;

  const statusMap = (rows: { status: string; _count: number }[]) =>
    Object.fromEntries(rows.map((r) => [r.status, r._count])) as Record<string, number>;
  const students = statusMap(studentStatus);
  const teachers = statusMap(teacherStatus);
  const sumValues = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
  const att = statusMap(attendanceGroups);
  const attTotal = sumValues(att);
  const attPresent = (att.PRESENT ?? 0) + (att.LATE ?? 0);
  const attempts = statusMap(attemptStatus);
  const scores = attemptScores.map((a) => a.percentage ?? 0);
  const buckets = [
    { label: 'Below 40%', value: scores.filter((s) => s < 40).length },
    { label: '40–59%', value: scores.filter((s) => s >= 40 && s < 60).length },
    { label: '60–79%', value: scores.filter((s) => s >= 60 && s < 80).length },
    { label: '80%+', value: scores.filter((s) => s >= 80).length },
  ];
  const admins = await prisma.user.count({ where: { role: { in: ADMIN_PANEL_ROLES }, status: 'ACTIVE' } });

  return {
    students: { total: sumValues(students), active: students.ACTIVE ?? 0, suspended: students.SUSPENDED ?? 0, deactivated: students.DEACTIVATED ?? 0, pending: students.PENDING_VERIFICATION ?? 0, inactive: inactiveStudents },
    teachers: { total: sumValues(teachers), active: teachers.ACTIVE ?? 0, suspended: teachers.SUSPENDED ?? 0, deactivated: teachers.DEACTIVATED ?? 0, pending: teachers.PENDING_VERIFICATION ?? 0, inactive: inactiveTeachers, loggedIn7d: teachersActive7d },
    logins: { daily, weekly, monthly },
    attendance: { windowDays: 30, total: attTotal, rate: pct(attPresent, attTotal), present: att.PRESENT ?? 0, late: att.LATE ?? 0, absent: att.ABSENT ?? 0, excused: att.EXCUSED ?? 0 },
    teacherActivity: { attendanceMarked30d: attendanceMarkedByTeachers, assignmentsCreated30d, submissionsGraded30d: gradedSubmissions30d },
    assignments: {
      published: assignmentTotals.find((a) => a.isPublished)?._count ?? 0,
      draft: assignmentTotals.find((a) => !a.isPublished)?._count ?? 0,
      submissions: submissionTotals.reduce((s, r) => s + r._count, 0),
      graded: submissionTotals.find((r) => r.status === 'GRADED')?._count ?? 0,
    },
    exams: { tests: testTotals, attempts: sumValues(attempts), inProgress: attempts.IN_PROGRESS ?? 0, completed: (attempts.SUBMITTED ?? 0) + (attempts.GRADED ?? 0) },
    performance: { averagePercentage: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null, sample: scores.length, distribution: buckets },
    recentAdminActivity: recentAdminActivity.map((l) => ({
      id: l.id, action: l.action, entity: l.entity, status: l.status, createdAt: l.createdAt,
      actor: l.user ? `${l.user.firstName} ${l.user.lastName}` : 'System',
    })),
    security: { failedLogins24h, lockouts7d, lockedNow: lockedAccounts },
    approvals: { pending: pendingApprovals },
    system: { database: 'ok' as const, dbLatencyMs, activeSessions, jwtConfigured: (process.env.JWT_SECRET?.length ?? 0) >= 32, ipRestriction: Boolean(process.env.ADMIN_ALLOWED_IPS) },
  };
}

// ---------------------------------------------------------------- monitoring

export type Flag = 'LOCKED' | 'FAILED_LOGINS' | 'INACTIVE' | 'NEVER_LOGGED_IN' | 'MANY_DEVICES' | 'SUSPENDED';

async function loginSignals(userIds: string[]) {
  const [failed, sessions] = await Promise.all([
    prisma.auditLog.groupBy({ by: ['userId'], where: { userId: { in: userIds }, action: 'LOGIN_FAILED', createdAt: { gte: daysAgo(7) } }, _count: true }),
    prisma.session.findMany({ where: { userId: { in: userIds }, expiresAt: { gt: new Date() } }, select: { userId: true, ipAddress: true } }),
  ]);
  const failedBy = new Map(failed.map((f) => [f.userId as string, f._count]));
  const sessionsBy = new Map<string, { count: number; ips: Set<string> }>();
  for (const s of sessions) {
    const e = sessionsBy.get(s.userId) ?? { count: 0, ips: new Set<string>() };
    e.count += 1; if (s.ipAddress) e.ips.add(s.ipAddress);
    sessionsBy.set(s.userId, e);
  }
  return { failedBy, sessionsBy };
}

function flagsFor(u: { status: string; lastLoginAt: Date | null; lockedUntil: Date | null }, failed: number, ips: number): Flag[] {
  const flags: Flag[] = [];
  if (u.status === 'SUSPENDED') flags.push('SUSPENDED');
  if (u.lockedUntil && u.lockedUntil.getTime() > Date.now()) flags.push('LOCKED');
  if (failed >= 3) flags.push('FAILED_LOGINS');
  if (ips >= 4) flags.push('MANY_DEVICES');
  if (u.status === 'ACTIVE') {
    if (!u.lastLoginAt) flags.push('NEVER_LOGGED_IN');
    else if (u.lastLoginAt.getTime() < daysAgo(INACTIVE_DAYS).getTime()) flags.push('INACTIVE');
  }
  return flags;
}

export interface MonitoringQuery { q?: string; status?: string; filter?: string; page?: number; limit?: number }

function userWhere(roles: string[], qy: MonitoringQuery): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = { role: { in: roles as never[] } };
  if (qy.status) where.status = qy.status as never;
  if (qy.q) {
    where.OR = [
      { firstName: { contains: qy.q, mode: 'insensitive' } },
      { lastName: { contains: qy.q, mode: 'insensitive' } },
      { email: { contains: qy.q, mode: 'insensitive' } },
    ];
  }
  if (qy.filter === 'inactive') {
    where.status = 'ACTIVE';
    where.AND = [{ OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: daysAgo(INACTIVE_DAYS) } }] }];
  }
  if (qy.filter === 'locked') where.lockedUntil = { gt: new Date() };
  return where;
}

export async function getStudentMonitoring(qy: MonitoringQuery) {
  const page = Math.max(1, qy.page ?? 1);
  const limit = Math.min(100, qy.limit ?? 25);
  const where = userWhere(['STUDENT'], qy);
  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit,
      select: {
        id: true, email: true, firstName: true, lastName: true, status: true, lastLoginAt: true, lockedUntil: true, createdAt: true,
        studentProfile: { select: { id: true, class: { select: { name: true } }, board: { select: { name: true } } } },
      },
    }),
  ]);
  const ids = users.map((u) => u.id);
  const profileIds = users.map((u) => u.studentProfile?.id).filter((x): x is string => Boolean(x));
  const [attendance, submissions, attempts, signals] = await Promise.all([
    prisma.attendanceRecord.groupBy({ by: ['studentId', 'status'], where: { studentId: { in: profileIds }, date: { gte: daysAgo(30) } }, _count: true }),
    prisma.assignmentSubmission.groupBy({ by: ['userId'], where: { userId: { in: ids } }, _count: true, _avg: { marks: true } }),
    prisma.testAttempt.groupBy({ by: ['userId'], where: { userId: { in: ids }, percentage: { not: null } }, _count: true, _avg: { percentage: true } }),
    loginSignals(ids),
  ]);
  const rows = users.map((u) => {
    const pid = u.studentProfile?.id;
    const mine = attendance.filter((a) => a.studentId === pid);
    const total30 = mine.reduce((s, a) => s + a._count, 0);
    const present = mine.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').reduce((s, a) => s + a._count, 0);
    const sub = submissions.find((s) => s.userId === u.id);
    const att = attempts.find((s) => s.userId === u.id);
    const failed = signals.failedBy.get(u.id) ?? 0;
    const sess = signals.sessionsBy.get(u.id);
    return {
      id: u.id, name: `${u.firstName} ${u.lastName}`, email: u.email, status: u.status, lastLoginAt: u.lastLoginAt,
      className: u.studentProfile?.class?.name ?? null, board: u.studentProfile?.board?.name ?? null,
      attendanceRate: total30 ? pct(present, total30) : null, attendanceSessions: total30,
      assignmentsSubmitted: sub?._count ?? 0, averageMarks: sub?._avg.marks != null ? Math.round(sub._avg.marks) : null,
      testsTaken: att?._count ?? 0, averageTestPercentage: att?._avg.percentage != null ? Math.round(att._avg.percentage) : null,
      activeSessions: sess?.count ?? 0, failedLogins7d: failed,
      flags: flagsFor(u, failed, sess?.ips.size ?? 0),
    };
  });
  return { rows, pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } };
}

export async function getTeacherMonitoring(qy: MonitoringQuery) {
  const page = Math.max(1, qy.page ?? 1);
  const limit = Math.min(100, qy.limit ?? 25);
  const where = userWhere(['TEACHER', 'MENTOR'], qy);
  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit,
      select: {
        id: true, email: true, firstName: true, lastName: true, role: true, status: true, lastLoginAt: true, lockedUntil: true,
        teacherProfile: { select: { id: true, subjects: true, isVerified: true, _count: { select: { assignmentsGiven: true, batches: true, timetableSlots: true, liveSessions: true } } } },
      },
    }),
  ]);
  const ids = users.map((u) => u.id);
  const profileIds = users.map((u) => u.teacherProfile?.id).filter((x): x is string => Boolean(x));
  const [marked, graded, assignments30, approvals, activity, signals] = await Promise.all([
    prisma.attendanceRecord.groupBy({ by: ['markedById'], where: { markedById: { in: ids }, createdAt: { gte: daysAgo(30) } }, _count: true }),
    prisma.assignmentSubmission.findMany({ where: { gradedAt: { gte: daysAgo(30) }, assignment: { teacherId: { in: profileIds } } }, select: { assignment: { select: { teacherId: true } } } }),
    prisma.assignment.groupBy({ by: ['teacherId'], where: { teacherId: { in: profileIds }, createdAt: { gte: daysAgo(30) } }, _count: true }),
    prisma.changeRequest.groupBy({ by: ['requesterId'], where: { requesterId: { in: ids }, status: 'PENDING' }, _count: true }),
    prisma.auditLog.groupBy({ by: ['userId'], where: { userId: { in: ids }, createdAt: { gte: daysAgo(30) }, NOT: { action: { in: ['LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGOUT'] } } }, _count: true }),
    loginSignals(ids),
  ]);
  const rows = users.map((u) => {
    const pid = u.teacherProfile?.id;
    const failed = signals.failedBy.get(u.id) ?? 0;
    const sess = signals.sessionsBy.get(u.id);
    return {
      id: u.id, name: `${u.firstName} ${u.lastName}`, email: u.email, role: u.role, status: u.status, lastLoginAt: u.lastLoginAt,
      subjects: u.teacherProfile?.subjects ?? [], isVerified: u.teacherProfile?.isVerified ?? false,
      batches: u.teacherProfile?._count.batches ?? 0, timetableSlots: u.teacherProfile?._count.timetableSlots ?? 0,
      assignmentsTotal: u.teacherProfile?._count.assignmentsGiven ?? 0,
      assignments30d: assignments30.find((a) => a.teacherId === pid)?._count ?? 0,
      graded30d: graded.filter((g) => g.assignment.teacherId === pid).length,
      attendanceMarked30d: marked.find((m) => m.markedById === u.id)?._count ?? 0,
      actions30d: activity.find((a) => a.userId === u.id)?._count ?? 0,
      pendingApprovals: approvals.find((a) => a.requesterId === u.id)?._count ?? 0,
      activeSessions: sess?.count ?? 0, failedLogins7d: failed,
      flags: flagsFor(u, failed, sess?.ips.size ?? 0),
    };
  });
  return { rows, pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } };
}

// ---------------------------------------------------------------- single user

export async function getUserSnapshot(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true, email: true, firstName: true, lastName: true, phone: true, role: true, status: true, emailVerified: true,
      lastLoginAt: true, createdAt: true, failedLoginCount: true, lockedUntil: true,
      studentProfile: { select: { id: true, school: true, city: true, guardianName: true, guardianPhone: true, class: { select: { name: true } }, board: { select: { name: true } } } },
      teacherProfile: { select: { id: true, qualification: true, experience: true, subjects: true, specializations: true, isVerified: true } },
    },
  });
  if (!user) return null;

  const [sessions, actorLogs, targetLogs] = await Promise.all([
    prisma.session.findMany({ where: { userId: id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' }, take: 20, select: { id: true, ipAddress: true, userAgent: true, createdAt: true, lastSeenAt: true, expiresAt: true } }),
    prisma.auditLog.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 25 }),
    prisma.auditLog.findMany({ where: { entity: 'User', entityId: id, NOT: { userId: id } }, orderBy: { createdAt: 'desc' }, take: 15, include: { user: { select: { firstName: true, lastName: true } } } }),
  ]);

  let student = null;
  let teacher = null;
  if (user.studentProfile) {
    const sid = user.studentProfile.id;
    const [attendance, submissions, attempts, enrolments] = await Promise.all([
      prisma.attendanceRecord.findMany({ where: { studentId: sid }, orderBy: { date: 'desc' }, take: 15, select: { date: true, status: true, sessionName: true, mode: true } }),
      prisma.assignmentSubmission.findMany({ where: { userId: id }, orderBy: { submittedAt: 'desc' }, take: 10, select: { id: true, submittedAt: true, marks: true, status: true, assignment: { select: { title: true, totalMarks: true } } } }),
      prisma.testAttempt.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, status: true, scored: true, totalMarks: true, percentage: true, submittedAt: true, test: { select: { title: true } } } }),
      prisma.enrolment.count({ where: { userId: id } }),
    ]);
    const present = attendance.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
    student = { attendance, attendanceRate: attendance.length ? pct(present, attendance.length) : null, submissions, attempts, enrolments };
  }
  if (user.teacherProfile) {
    const tid = user.teacherProfile.id;
    const [assignments, graded, marked, batches, requests] = await Promise.all([
      prisma.assignment.findMany({ where: { teacherId: tid }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, title: true, isPublished: true, dueDate: true, _count: { select: { submissions: true } } } }),
      prisma.assignmentSubmission.count({ where: { assignment: { teacherId: tid }, status: 'GRADED' } }),
      prisma.attendanceRecord.count({ where: { markedById: id } }),
      prisma.batch.count({ where: { teacherId: tid } }),
      prisma.changeRequest.findMany({ where: { requesterId: id }, orderBy: { createdAt: 'desc' }, take: 5 }),
    ]);
    teacher = { assignments, gradedTotal: graded, attendanceMarkedTotal: marked, batches, requests };
  }
  return { user, sessions, actorLogs, targetLogs, student, teacher };
}

// ---------------------------------------------------------------- alerts

export async function getSecurityAlerts(days = 7) {
  const since = daysAgo(days);
  const [failedByIp, recent, locked, inactive] = await Promise.all([
    prisma.$queryRaw<{ ip: string; failures: number; accounts: number; last: Date }[]>`
      SELECT "ipAddress" AS ip, COUNT(*)::int AS failures, COUNT(DISTINCT COALESCE("userId", "metadata"->>'attemptedEmail'))::int AS accounts, MAX("createdAt") AS last
      FROM "AuditLog"
      WHERE action = 'LOGIN_FAILED' AND "createdAt" >= ${since} AND "ipAddress" IS NOT NULL
      GROUP BY "ipAddress" HAVING COUNT(*) >= 3 ORDER BY failures DESC LIMIT 20`,
    prisma.auditLog.findMany({
      where: { createdAt: { gte: since }, OR: [{ status: { in: ['FAILURE', 'DENIED'] } }, { action: { in: ['ACCOUNT_LOCKED'] } }] },
      orderBy: { createdAt: 'desc' }, take: 50,
      include: { user: { select: { firstName: true, lastName: true, email: true } } },
    }),
    prisma.user.findMany({ where: { lockedUntil: { gt: new Date() } }, select: { id: true, email: true, firstName: true, lastName: true, role: true, lockedUntil: true } }),
    prisma.user.count({ where: { status: 'ACTIVE', role: { in: ['STUDENT', 'TEACHER', 'MENTOR'] }, OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: daysAgo(INACTIVE_DAYS) } }] } }),
  ]);
  return { windowDays: days, suspiciousIps: failedByIp, recent, locked, inactiveAccounts: inactive };
}
