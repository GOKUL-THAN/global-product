import prisma from '@/lib/db';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { hasPermission } from '@/lib/rbac';
import { getUserSnapshot } from '@/lib/adminAnalytics';
import { Metric } from '@/components/admin/Charts';
import UserControls from './UserControls';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'User — Admin', robots: { index: false, follow: false } };

const fmt = (d: Date | null | undefined) => d ? d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—';
const fmtDay = (d: Date | null | undefined) => d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—';

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card p-5"><h2 className="mb-3 font-display font-bold text-slate-900">{title}</h2>{children}</section>;
}

export default async function UserDetailPage({ params }: { params: { id: string } }) {
  const admin = await getCurrentUser();
  if (!admin) return null;
  if (!hasPermission(admin.role, 'users:read')) redirect('/');

  const snap = await getUserSnapshot(params.id);
  if (!snap) notFound();
  const { user, sessions, actorLogs, targetLogs, student, teacher } = snap;
  const canWrite = hasPermission(admin.role, 'users:write');
  const isSuper = admin.role === 'SUPER_ADMIN';
  const detail = await prisma.accountDetail.findUnique({ where: { userId: user.id } });
  const locked = Boolean(user.lockedUntil && user.lockedUntil.getTime() > Date.now());

  const initial: Record<string, string | boolean> = {
    firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone ?? '',
    school: user.studentProfile?.school ?? '', city: user.studentProfile?.city ?? '',
    guardianName: user.studentProfile?.guardianName ?? '', guardianPhone: user.studentProfile?.guardianPhone ?? '',
    qualification: user.teacherProfile?.qualification ?? '', experience: user.teacherProfile?.experience ?? '',
    subjects: user.teacherProfile?.subjects.join(', ') ?? '', specializations: user.teacherProfile?.specializations.join(', ') ?? '',
    isVerified: user.teacherProfile?.isVerified ?? false,
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <Link href="/users" className="text-sm font-semibold text-blue-700">← Users &amp; roles</Link>
        <h1 className="mt-2">{user.firstName} {user.lastName}</h1>
        <p className="admin-subtitle">{detail && `${detail.loginId} · `}{user.email} · {user.role.replace(/_/g, ' ')} · {user.status.replace(/_/g, ' ')}{locked && ' · LOCKED'}</p>
        {hasPermission(admin.role, 'monitoring:read') && ['STUDENT', 'TEACHER', 'MENTOR', 'PARENT'].includes(user.role) && (
          <>
          <Link href={`/users/${user.id}/record`} className="btn-primary mt-3 inline-flex px-4 py-2 text-sm">Open full portal record</Link>
          <Link href={`/users/${user.id}/documents`} className="btn-secondary ml-2 mt-3 inline-flex px-4 py-2 text-sm">ID card &amp; certificates</Link>
          </>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Last sign-in" value={user.lastLoginAt ? fmtDay(user.lastLoginAt) : 'Never'} />
        <Metric label="Joined" value={fmtDay(user.createdAt)} />
        <Metric label="Active sessions" value={sessions.length} />
        <Metric label="Failed sign-ins" value={user.failedLoginCount} />
      </div>

      {student && (
        <Card title="Student dashboard view">
          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <Metric label="Attendance" value={student.attendanceRate === null ? '—' : `${student.attendanceRate}%`} note="last 15 records" />
            <Metric label="Enrolments" value={student.enrolments} />
            <Metric label="Assignments" value={student.submissions.length} note="latest 10" />
            <Metric label="Exams" value={student.attempts.length} note="latest 10" />
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <div><h3 className="mb-2 text-sm font-bold text-slate-700">Attendance</h3><ul className="space-y-1 text-sm">{student.attendance.map((a, i) => <li key={i} className="flex justify-between"><span>{fmtDay(a.date)} · {a.sessionName ?? 'Session'}</span><b className={a.status === 'ABSENT' ? 'text-red-600' : 'text-emerald-700'}>{a.status}</b></li>)}{!student.attendance.length && <li className="text-slate-400">No records</li>}</ul></div>
            <div><h3 className="mb-2 text-sm font-bold text-slate-700">Assignments</h3><ul className="space-y-1 text-sm">{student.submissions.map((s) => <li key={s.id} className="flex justify-between gap-2"><span className="truncate">{s.assignment.title}</span><b>{s.marks !== null ? `${s.marks}/${s.assignment.totalMarks ?? '—'}` : s.status}</b></li>)}{!student.submissions.length && <li className="text-slate-400">None submitted</li>}</ul></div>
            <div><h3 className="mb-2 text-sm font-bold text-slate-700">Examinations</h3><ul className="space-y-1 text-sm">{student.attempts.map((a) => <li key={a.id} className="flex justify-between gap-2"><span className="truncate">{a.test.title}</span><b>{a.percentage !== null ? `${Math.round(a.percentage)}%` : a.status}</b></li>)}{!student.attempts.length && <li className="text-slate-400">No attempts</li>}</ul></div>
          </div>
        </Card>
      )}

      {teacher && (
        <Card title="Teacher dashboard view">
          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <Metric label="Batches" value={teacher.batches} />
            <Metric label="Assignments" value={teacher.assignments.length} note="latest 10" />
            <Metric label="Submissions graded" value={teacher.gradedTotal} />
            <Metric label="Attendance marked" value={teacher.attendanceMarkedTotal} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <div><h3 className="mb-2 text-sm font-bold text-slate-700">Assignments created</h3><ul className="space-y-1 text-sm">{teacher.assignments.map((a) => <li key={a.id} className="flex justify-between gap-2"><span className="truncate">{a.title}{!a.isPublished && ' (draft)'}</span><b>{a._count.submissions} submissions</b></li>)}{!teacher.assignments.length && <li className="text-slate-400">None yet</li>}</ul></div>
            <div><h3 className="mb-2 text-sm font-bold text-slate-700">Updates sent for approval</h3><ul className="space-y-1 text-sm">{teacher.requests.map((r) => <li key={r.id} className="flex justify-between gap-2"><span className="truncate">{r.summary}</span><b>{r.status}</b></li>)}{!teacher.requests.length && <li className="text-slate-400">None</li>}</ul></div>
          </div>
        </Card>
      )}

      {canWrite && (
        <Card title="Manage account">
          <UserControls
            userId={user.id} isSelf={user.id === admin.id} canDelete={isSuper} canChangeRole={isSuper}
            isLocked={locked} hasStudent={Boolean(user.studentProfile)} hasTeacher={Boolean(user.teacherProfile)}
            initial={initial} role={user.role} status={user.status}
          />
        </Card>
      )}

      <Card title="Devices & active sessions">
        {sessions.length === 0 ? <p className="text-sm text-slate-500">No active sessions.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {sessions.map((s) => (
              <li key={s.id} className="py-2"><b>{s.ipAddress ?? 'Unknown IP'}</b> <span className="text-slate-500">· {s.userAgent?.slice(0, 90) ?? 'Unknown device'}</span>
                <p className="text-xs text-slate-400">Signed in {fmt(s.createdAt)} · last seen {fmt(s.lastSeenAt)} · expires {fmt(s.expiresAt)}</p></li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Actions by this user">
          <ul className="divide-y divide-slate-100 text-sm">
            {actorLogs.map((l) => <li key={l.id} className="flex flex-wrap items-center gap-2 py-2"><span className="font-mono text-xs rounded bg-slate-100 px-2 py-0.5">{l.action}</span><span className={l.status === 'SUCCESS' ? 'text-slate-500' : 'font-semibold text-red-600'}>{l.status}</span><span className="ml-auto text-xs text-slate-400">{fmt(l.createdAt)}</span></li>)}
            {!actorLogs.length && <li className="py-2 text-slate-400">No activity recorded.</li>}
          </ul>
        </Card>
        <Card title="Changes made to this account">
          <ul className="divide-y divide-slate-100 text-sm">
            {targetLogs.map((l) => (
              <li key={l.id} className="py-2"><span className="font-mono text-xs rounded bg-slate-100 px-2 py-0.5">{l.action}</span> <span className="text-slate-500">by {l.user ? `${l.user.firstName} ${l.user.lastName}` : 'System'}</span>
                <p className="text-xs text-slate-400">{fmt(l.createdAt)}{l.previousValue ? ` · was ${JSON.stringify(l.previousValue)}` : ''}{l.newValue ? ` → ${JSON.stringify(l.newValue)}` : ''}</p></li>
            ))}
            {!targetLogs.length && <li className="py-2 text-slate-400">No changes recorded.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
