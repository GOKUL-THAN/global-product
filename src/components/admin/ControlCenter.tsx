import Link from 'next/link';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { getAdminOverview } from '@/lib/adminAnalytics';
import { BarSeries, Meter, Metric } from './Charts';

type Overview = Awaited<ReturnType<typeof getAdminOverview>>;

function Panel({ title, action, children }: { title: string; action?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-display font-bold text-slate-900">{title}</h2>
        {action && <Link href={action.href} className="text-sm font-semibold text-blue-700">{action.label}</Link>}
      </div>
      {children}
    </section>
  );
}

export default async function ControlCenter({ canSeeSecurity }: { canSeeSecurity: boolean }) {
  let o: Overview;
  try {
    o = await getAdminOverview();
  } catch {
    return (
      <section className="card p-5 text-sm text-slate-600">
        The control-center analytics could not be loaded. The database may need the latest schema (<code>prisma db push</code>).
      </section>
    );
  }
  const alerts = o.security.failedLogins24h + o.security.lockedNow;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Students" value={o.students.total} note={`${o.students.active} active · ${o.students.inactive} inactive 30d`} />
        <Metric label="Teachers" value={o.teachers.total} note={`${o.teachers.active} active · ${o.teachers.loggedIn7d} signed in this week`} />
        <Metric label="Attendance (30 days)" value={`${o.attendance.rate}%`} note={`${o.attendance.total} sessions recorded`} tone="text-emerald-700" />
        <Metric label="Average exam score" value={o.performance.averagePercentage === null ? '—' : `${o.performance.averagePercentage}%`} note={`${o.exams.attempts} attempts on ${o.exams.tests} tests`} tone="text-violet-700" />
      </div>

      {canSeeSecurity && (
        <section className={`card flex flex-wrap items-center gap-4 p-5 ${alerts ? 'border-amber-300 bg-amber-50/60' : ''}`}>
          {alerts ? <AlertTriangle className="h-6 w-6 text-amber-600" aria-hidden="true" /> : <ShieldCheck className="h-6 w-6 text-emerald-600" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <p className="font-display font-bold text-slate-900">{alerts ? 'Security needs attention' : 'No security alerts'}</p>
            <p className="text-sm text-slate-600">
              {o.security.failedLogins24h} failed sign-ins in 24h · {o.security.lockedNow} locked account(s) · {o.security.lockouts7d} lockouts this week
            </p>
          </div>
          <Link href="/security" className="btn-secondary">Open security centre</Link>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Panel title="Sign-in activity — last 14 days">
            <BarSeries data={o.logins.daily} />
            <div className="mt-4 grid grid-cols-2 gap-6">
              <div><p className="mb-2 text-xs font-bold uppercase text-slate-500">Weekly (8 weeks)</p><BarSeries data={o.logins.weekly} tone="bg-sky-500" height={64} /></div>
              <div><p className="mb-2 text-xs font-bold uppercase text-slate-500">Monthly (6 months)</p><BarSeries data={o.logins.monthly} tone="bg-violet-500" height={64} /></div>
            </div>
          </Panel>

          <Panel title="Assignments & examinations" action={{ href: '/monitoring', label: 'Open monitoring' }}>
            <div className="grid gap-3 sm:grid-cols-4">
              <Metric label="Assignments" value={o.assignments.published} note={`${o.assignments.draft} drafts`} />
              <Metric label="Submissions" value={o.assignments.submissions} note={`${o.assignments.graded} graded`} />
              <Metric label="Exam attempts" value={o.exams.attempts} note={`${o.exams.inProgress} in progress`} />
              <Metric label="Completed" value={o.exams.completed} />
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Meter label="Assignments graded" value={o.assignments.submissions ? Math.round((o.assignments.graded / o.assignments.submissions) * 100) : 0} tone="bg-blue-600" />
              <Meter label="Exam attempts completed" value={o.exams.attempts ? Math.round((o.exams.completed / o.exams.attempts) * 100) : 0} tone="bg-violet-600" />
            </div>
          </Panel>

          <Panel title="Academic performance">
            {o.performance.sample === 0 ? (
              <p className="text-sm text-slate-500">No graded exam attempts yet.</p>
            ) : (
              <BarSeries data={o.performance.distribution} tone="bg-emerald-500" height={80} />
            )}
            <p className="mt-2 text-xs text-slate-500">Distribution of the latest {o.performance.sample} graded attempts.</p>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Attendance (30 days)">
            <div className="space-y-3">
              <Meter label="Present or late" value={o.attendance.rate} note={`${o.attendance.present} present · ${o.attendance.late} late · ${o.attendance.absent} absent · ${o.attendance.excused} excused`} />
            </div>
          </Panel>

          <Panel title="Teacher activity (30 days)" action={{ href: '/monitoring?portal=teacher', label: 'Details' }}>
            <ul className="space-y-2 text-sm">
              <li className="flex justify-between"><span className="text-slate-600">Attendance records marked</span><b>{o.teacherActivity.attendanceMarked30d}</b></li>
              <li className="flex justify-between"><span className="text-slate-600">Assignments created</span><b>{o.teacherActivity.assignmentsCreated30d}</b></li>
              <li className="flex justify-between"><span className="text-slate-600">Submissions graded</span><b>{o.teacherActivity.submissionsGraded30d}</b></li>
              <li className="flex justify-between"><span className="text-slate-600">Pending teacher approvals</span><Link href="/approvals" className="font-bold text-blue-700">{o.approvals.pending}</Link></li>
            </ul>
          </Panel>

          <Panel title="System health">
            <ul className="space-y-2 text-sm">
              <li className="flex items-center justify-between"><span className="text-slate-600">Database</span><span className="flex items-center gap-1 font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Online · {o.system.dbLatencyMs} ms</span></li>
              <li className="flex justify-between"><span className="text-slate-600">Active sessions</span><b>{o.system.activeSessions}</b></li>
              <li className="flex justify-between"><span className="text-slate-600">Token secret</span><b className={o.system.jwtConfigured ? 'text-emerald-700' : 'text-red-600'}>{o.system.jwtConfigured ? 'Configured' : 'Weak / missing'}</b></li>
              <li className="flex justify-between"><span className="text-slate-600">Admin IP restriction</span><b>{o.system.ipRestriction ? 'On' : 'Off'}</b></li>
            </ul>
          </Panel>
        </div>
      </div>

      <Panel title="Recent administrative activity" action={{ href: '/audit-logs', label: 'View audit log' }}>
        {o.recentAdminActivity.length === 0 ? (
          <p className="text-sm text-slate-500">No admin actions recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {o.recentAdminActivity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="font-mono text-xs rounded bg-slate-100 px-2 py-0.5 text-slate-700">{a.action}</span>
                <span className="text-slate-600">{a.entity}</span>
                <span className="font-medium text-slate-900">{a.actor}</span>
                <span className="ml-auto text-xs text-slate-400">{a.createdAt.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
