import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { getParentLinkedChildren } from '@/lib/parentData';
import { Users, TrendingUp, CalendarCheck, ClipboardCheck, CreditCard, ArrowRight, MessageSquare } from 'lucide-react';
import { Hero, HeroAction, StatTile } from '@/components/portal/Widgets';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Parent Dashboard' };

export default async function ParentDashboardPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const links = await getParentLinkedChildren(user.id, {
    board: { select: { shortName: true } },
    class: { select: { name: true } },
    user: {
      select: {
        firstName: true, lastName: true,
        email: true,
        enrolments: { select: { id: true } },
        _count: { select: { testAttempts: { where: { status: { in: ['SUBMITTED', 'GRADED'] } } } } },
      },
    },
    attendances: { select: { status: true }, orderBy: { date: 'desc' }, take: 50 },
    feeInvoices: { select: { status: true } },
  });

  return (
    <div className="max-w-6xl space-y-6">
      <Hero eyebrow="Parent dashboard" title={`Welcome, ${user.firstName}`} subtitle="Attendance, progress, results and fees for your children.">
        <HeroAction href="/parent/settings" primary><MessageSquare className="h-4 w-4" /> Message faculty</HeroAction>
        <HeroAction href="/parent/pulse">Child Pulse</HeroAction>
        <HeroAction href="/parent/children"><Users className="h-4 w-4" /> My children</HeroAction>
      </Hero>

      {links.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <Users className="w-12 h-12 text-brand-600 mx-auto" />
          <h2 className="font-display font-bold text-lg text-gray-900">No children linked yet</h2>
          <p className="text-sm text-gray-500 max-w-md mx-auto">
            Send a request with your child&apos;s student email address. Their records appear once they approve it.
          </p>
          <Link href="/parent/children" className="btn-primary text-sm px-5 py-2.5 inline-flex">
            Link a child account <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        links.map((link) => {
          const st = link.student;
          const totalAtt = st.attendances.length;
          const presentAtt = st.attendances.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
          const attPct = totalAtt > 0 ? Math.round((presentAtt / totalAtt) * 100) : null;
          const pendingFees = st.feeInvoices.filter((f) => f.status !== 'PAID' && f.status !== 'REFUNDED').length;
          const details = [st.board?.shortName, st.class?.name, st.user.email].filter(Boolean).join(' · ');

          return (
            <section key={link.id} className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-100 text-sm font-bold text-accent-800">
                  {st.user.firstName[0]}{st.user.lastName[0]}
                </span>
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-lg text-gray-900">{st.user.firstName} {st.user.lastName}</h2>
                  <p className="truncate text-xs text-gray-500">{details}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <StatTile icon={CalendarCheck} label="Attendance" value={attPct !== null ? `${attPct}%` : '—'} hint={attPct !== null && attPct < 75 ? 'Below 75%' : `${totalAtt} recorded sessions`} href="/parent/attendance" tone={attPct !== null && attPct < 75 ? 'red' : 'teal'} />
                <StatTile icon={TrendingUp} label="Enrolled courses" value={st.user.enrolments.length} href="/parent/progress" />
                <StatTile icon={ClipboardCheck} label="Tests taken" value={st.user._count.testAttempts} href="/parent/test-results" tone="gold" />
                <StatTile icon={CreditCard} label="Pending invoices" value={pendingFees} hint={pendingFees ? 'Payment due' : 'All clear'} href="/parent/fees" tone={pendingFees ? 'red' : 'slate'} />
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
