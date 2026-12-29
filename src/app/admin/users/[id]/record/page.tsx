import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { hasPermission } from '@/lib/rbac';
import { recordAudit } from '@/lib/audit';
import { loadPulses } from '@/lib/pulseData';
import { parentSections, studentSections, teacherSections, ROW_LIMIT, type Cell, type RecordSection } from '@/lib/portalRecord';
import IssueCertificate from './IssueCertificate';
import { Bars, LevelBadge, Panel, ScoreOrb, SignalList } from '@/components/pulse/PulseViews';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Portal record — Admin', robots: { index: false, follow: false } };

function Value({ cell }: { cell: Cell }) {
  if (typeof cell === 'string') return <>{cell}</>;
  // Uploaded files and submitted links are outside the admin addresses.
  return /^(\/api\/|https?:)/.test(cell.href)
    ? <a href={cell.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700">{cell.text}</a>
    : <Link href={cell.href} className="font-semibold text-blue-700">{cell.text}</Link>;
}

function Table({ section }: { section: RecordSection }) {
  return (
    <details id={section.id} open={section.rows.length > 0} className="card scroll-mt-20 overflow-hidden">
      <summary className="cursor-pointer px-5 py-3 font-display font-bold text-slate-900">
        {section.title} <span className="ml-1 text-xs font-semibold text-slate-400">{section.rows.length}{section.rows.length >= ROW_LIMIT ? '+ (latest shown)' : ''}</span>
      </summary>
      {section.rows.length === 0 ? <p className="px-5 pb-4 text-sm text-slate-400">No records.</p> : (
        <div className="max-h-[28rem] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0"><tr>{section.columns.map((c) => <th key={c} className="whitespace-nowrap px-4 py-2 text-left">{c}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {section.rows.map((row, i) => (
                <tr key={i} className="align-top">
                  {row.map((cell, n) => <td key={n} className="min-w-[90px] max-w-[360px] break-words px-4 py-2 text-slate-700"><Value cell={cell} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

export default async function PortalRecordPage({ params }: { params: { id: string } }) {
  const admin = await getCurrentUser();
  if (!admin) return null;
  if (!hasPermission(admin.role, 'monitoring:read')) redirect('/');

  const user = await prisma.user.findUnique({
    where: { id: params.id },
    select: { id: true, firstName: true, lastName: true, email: true, phone: true, role: true, status: true, lastLoginAt: true, studentProfile: { select: { id: true } }, teacherProfile: { select: { id: true } } },
  });
  if (!user) notFound();

  const showMoney = hasPermission(admin.role, 'payments:read');
  let portal: string | null = null;
  let sections: RecordSection[] = [];
  if (user.role === 'STUDENT' && user.studentProfile) {
    portal = 'Student portal';
    sections = await studentSections(user.id, user.studentProfile.id, showMoney);
  } else if ((user.role === 'TEACHER' || user.role === 'MENTOR') && user.teacherProfile) {
    portal = 'Teacher portal';
    sections = await teacherSections(user.id, user.teacherProfile.id);
  } else if (user.role === 'PARENT') {
    portal = 'Parent portal';
    sections = await parentSections(user.id, showMoney);
  }

  // Reading someone's whole record, messages included, is itself logged.
  if (portal) await recordAudit({ userId: admin.id, userRole: admin.role, action: 'VIEW_PORTAL_RECORD', entity: 'User', entityId: user.id });

  const [mine] = user.role === 'STUDENT' ? await loadPulses({ userId: user.id }, 1) : [];

  return (
    <div className="max-w-7xl space-y-5">
      <div>
        <Link href={`/users/${user.id}`} className="text-sm font-semibold text-blue-700">← Account controls</Link>
        <h1 className="mt-2">{user.firstName} {user.lastName}</h1>
        <p className="admin-subtitle">{portal ?? 'Staff account'} · {user.email}{user.phone ? ` · ${user.phone}` : ''} · {user.status.replace(/_/g, ' ')} · last sign-in {user.lastLoginAt ? user.lastLoginAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'never'}</p>
      </div>

      {!portal && <p className="card p-6 text-sm text-slate-500">This account has no student, teacher or parent portal records.</p>}

      {mine && (
        <Panel title="Learning pulse">
          <div className="grid items-center gap-5 md:grid-cols-[auto_1fr_1fr]">
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-[#070d24] p-3"><ScoreOrb score={mine.pulse.score} level={mine.pulse.level} size={128} /><LevelBadge level={mine.pulse.level} /></div>
            <Bars items={mine.pulse.factors.map((f) => ({ label: f.label, value: f.value }))} />
            <SignalList signals={mine.pulse.signals} />
          </div>
        </Panel>
      )}

      {mine && (
        <Link href={`/users/${user.id}/report`} className="btn-primary inline-flex px-4 py-2 text-sm">Open report card</Link>
      )}
      {mine && hasPermission(admin.role, 'users:write') && <IssueCertificate userId={user.id} />}

      {sections.length > 0 && (
        <nav aria-label="Record sections" className="flex flex-wrap gap-2">
          {sections.map((s) => <a key={s.id} href={`#${s.id}`} className="admin-chip">{s.title} · {s.rows.length}</a>)}
        </nav>
      )}

      {sections.map((s) => <Table key={s.id} section={s} />)}
    </div>
  );
}
