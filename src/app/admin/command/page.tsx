import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { hasPermission } from '@/lib/rbac';
import { byNeed, loadPulses } from '@/lib/pulseData';
import { classSummary } from '@/lib/pulseSummary';
import { getTeacherMonitoring } from '@/lib/adminAnalytics';
import { Bars, HoloPanel, Panel } from '@/components/pulse/PulseViews';
import RadarTable from '@/components/pulse/RadarTable';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Command Center — Admin', robots: { index: false, follow: false } };

const PULSE_LIMIT = 500;
const VIEWS = [['students', 'Student portal'], ['teachers', 'Teacher portal'], ['parents', 'Parent portal']] as const;

export default async function CommandCenterPage({ searchParams }: { searchParams: { view?: string; q?: string } }) {
  const admin = await getCurrentUser();
  if (!admin) return null;
  if (!hasPermission(admin.role, 'monitoring:read')) redirect('/');

  const view = VIEWS.find(([key]) => key === searchParams.view)?.[0] ?? 'students';
  const q = searchParams.q?.trim() || undefined;
  const nameMatch = q ? { OR: (['firstName', 'lastName', 'email'] as const).map((field) => ({ [field]: { contains: q, mode: 'insensitive' as const } })) } : {};

  const [students, studentCount, teacherCount, parentCount] = await Promise.all([
    loadPulses({}, PULSE_LIMIT),
    prisma.user.count({ where: { role: 'STUDENT' } }),
    prisma.user.count({ where: { role: { in: ['TEACHER', 'MENTOR'] } } }),
    prisma.user.count({ where: { role: 'PARENT' } }),
  ]);
  const summary = classSummary(students);
  const needle = q?.toLowerCase();

  const teachers = view === 'teachers' ? (await getTeacherMonitoring({ q, limit: 100 })).rows : [];
  const parents = view === 'parents'
    ? await prisma.user.findMany({
        where: { role: 'PARENT', ...nameMatch },
        orderBy: { createdAt: 'desc' }, take: 100,
        select: {
          id: true, firstName: true, lastName: true, email: true, lastLoginAt: true,
          parentProfile: { select: { children: { select: { verified: true, student: { select: { id: true, user: { select: { id: true, firstName: true, lastName: true } } } } } } } },
        },
      })
    : [];
  const scoreOf = new Map(students.map((s) => [s.profileId, s.pulse.score]));
  const head = (columns: string[]) => <thead><tr>{columns.map((h) => <th key={h} className="whitespace-nowrap px-4 py-3 text-left">{h}</th>)}</tr></thead>;

  return (
    <div className="max-w-7xl space-y-6">
      <HoloPanel eyebrow="Command Center" title="The whole academy, live" subtitle="Every student, teacher and parent portal from one place. Open a name to see their complete record.">
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
          {[
            ['Students', studentCount], ['Teachers', teacherCount], ['Parents', parentCount], ['Academy pulse', summary.average ?? '—'],
            ['On track', summary.onTrack], ['Watch', summary.watch], ['Need help', summary.atRisk],
          ].map(([label, value]) => (
            <div key={label as string} className="rounded-xl border border-white/10 bg-white/5 p-3">
              <dt className="text-xs text-white/60">{label}</dt>
              <dd className="font-display text-2xl font-black">{value}</dd>
            </div>
          ))}
        </dl>
      </HoloPanel>

      <Panel title="Academy subject heat, weakest first">
        {summary.subjects.length
          ? <Bars items={summary.subjects.map((s) => ({ label: s.subject, value: s.value, note: `${s.students} student${s.students > 1 ? 's' : ''}` }))} />
          : <p className="text-sm text-slate-500">Appears after tests are graded.</p>}
      </Panel>

      <div className="flex flex-wrap items-center gap-2">
        {VIEWS.map(([key, label]) => <Link key={key} href={`/command?view=${key}`} className={`admin-chip ${view === key ? 'admin-chip-active' : ''}`}>{label}</Link>)}
        <form className="ml-auto flex gap-2" action="">
          <input type="hidden" name="view" value={view} />
          <input name="q" defaultValue={q} placeholder="Search by name" aria-label="Search by name" className="input-field w-56" />
          <button className="btn-primary">Search</button>
        </form>
      </div>

      {view === 'students' && (
        <Panel title={`Students by need${students.length >= PULSE_LIMIT ? ` (first ${PULSE_LIMIT})` : ''}`}>
          <RadarTable rows={students.filter((s) => !needle || s.name.toLowerCase().includes(needle)).sort(byNeed)} recordHref={(row) => `/users/${row.userId}/record`} />
        </Panel>
      )}

      {view === 'teachers' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            {head(['Teacher', 'Subjects', 'Batches', 'Assignments 30d', 'Graded 30d', 'Attendance marked 30d', 'Awaiting approval'])}
            <tbody className="divide-y divide-slate-100">
              {teachers.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3"><Link href={`/users/${t.id}/record`} className="font-semibold text-blue-700">{t.name}</Link><p className="text-xs text-slate-400">{t.email}</p></td>
                  <td className="px-4 py-3">{t.subjects.join(', ') || '—'}</td>
                  <td className="px-4 py-3">{t.batches}</td>
                  <td className="px-4 py-3">{t.assignments30d}</td>
                  <td className="px-4 py-3">{t.graded30d}</td>
                  <td className="px-4 py-3">{t.attendanceMarked30d}</td>
                  <td className="px-4 py-3">{t.pendingApprovals}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!teachers.length && <p className="p-6 text-sm text-slate-500">No teachers found.</p>}
        </div>
      )}

      {view === 'parents' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            {head(['Parent', 'Children (pulse)', 'Last sign-in'])}
            <tbody className="divide-y divide-slate-100">
              {parents.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3"><Link href={`/users/${p.id}/record`} className="font-semibold text-blue-700">{p.firstName} {p.lastName}</Link><p className="text-xs text-slate-400">{p.email}</p></td>
                  <td className="px-4 py-3">
                    {p.parentProfile?.children.length
                      ? p.parentProfile.children.map((c) => (
                          <p key={c.student.id}>
                            <Link href={`/users/${c.student.user.id}/record`} className="text-blue-700">{c.student.user.firstName} {c.student.user.lastName}</Link>
                            <span className="text-slate-500"> · {c.verified ? scoreOf.get(c.student.id) ?? 'no score yet' : 'link not approved'}</span>
                          </p>
                        ))
                      : <span className="text-slate-400">No child linked</span>}
                  </td>
                  <td className="px-4 py-3">{p.lastLoginAt ? p.lastLoginAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Never'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!parents.length && <p className="p-6 text-sm text-slate-500">No parents found.</p>}
        </div>
      )}
    </div>
  );
}
