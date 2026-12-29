import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { formatDate } from '@/lib/dates';
import { childName, getParentLinkedChildren } from '@/lib/parentData';
import { Panel } from '@/components/pulse/PulseViews';
import NoChildren from '../NoChildren';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Achievements & Doubts — Parent Portal' };

export default async function ParentAchievementsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  // Only children who have approved the link.
  const links = await getParentLinkedChildren(user.id, { user: childName });
  const children = await Promise.all(links.map(async (link) => {
    const userId = link.student.userId;
    const [certificates, activities, doubts] = await Promise.all([
      prisma.certificate.findMany({ where: { userId }, orderBy: { issuedAt: 'desc' } }),
      prisma.activityRegistration.findMany({ where: { userId, status: { not: 'CANCELLED' } }, include: { activity: { select: { title: true } } }, orderBy: { createdAt: 'desc' } }),
      prisma.doubt.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 10, include: { replies: { orderBy: { createdAt: 'asc' }, select: { id: true, content: true, user: childName } } } }),
    ]);
    return { id: link.id, name: `${link.student.user.firstName} ${link.student.user.lastName}`, certificates, activities, doubts };
  }));

  return (
    <div className="max-w-5xl space-y-6">
      <h1 className="text-2xl font-display font-bold text-gray-900">Achievements &amp; Doubts</h1>
      {!children.length && <NoChildren />}
      {children.map((child) => (
        <section key={child.id} className="space-y-3">
          <h2 className="font-display text-lg font-bold text-gray-900">{child.name}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Panel title="Certificates">
              {child.certificates.length ? <ul className="space-y-1 text-sm">{child.certificates.map((c) => <li key={c.id} className="flex justify-between gap-2"><span>{c.title}</span><span className="text-xs text-gray-500">{formatDate(c.issuedAt)}</span></li>)}</ul> : <p className="text-sm text-gray-500">None yet.</p>}
            </Panel>
            <Panel title="Activities">
              {child.activities.length ? <ul className="space-y-1 text-sm">{child.activities.map((a) => <li key={a.id} className="flex justify-between gap-2"><span>{a.activity.title}</span><span className="text-xs text-gray-500">{a.status}</span></li>)}</ul> : <p className="text-sm text-gray-500">None yet.</p>}
            </Panel>
          </div>
          <Panel title="Recent doubts">
            {child.doubts.length ? (
              <ul className="space-y-3 text-sm">
                {child.doubts.map((d) => (
                  <li key={d.id}>
                    <p className="font-semibold text-gray-900">{d.title} <span className="text-xs font-normal text-gray-500">{d.status} · {formatDate(d.createdAt)}</span></p>
                    {d.replies.map((r) => <p key={r.id} className="mt-1 border-l-2 border-brand-200 pl-3 text-gray-600">{r.user.firstName}: {r.content}</p>)}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-gray-500">No doubts asked.</p>}
          </Panel>
        </section>
      ))}
    </div>
  );
}
