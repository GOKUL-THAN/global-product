import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { loadPulses } from '@/lib/pulseData';
import { HoloPanel, Panel } from '@/components/pulse/PulseViews';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Leaderboard — Student Portal' };

export default async function LeaderboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const me = await prisma.studentProfile.findUnique({ where: { userId: user.id }, select: { classId: true, class: { select: { name: true } } } });
  // Ranked within your own class only.
  const ranked = me?.classId ? (await loadPulses({ classId: me.classId }, 500)).sort((a, b) => b.pulse.xp - a.pulse.xp) : [];
  const mine = ranked.findIndex((s) => s.userId === user.id);
  const short = (name: string) => {
    const [first, ...rest] = name.split(' ');
    return rest.length ? `${first} ${rest[rest.length - 1][0] ?? ''}.` : first;
  };

  return (
    <div className="max-w-3xl space-y-6">
      <HoloPanel eyebrow="Leaderboard" title={mine >= 0 ? `You are #${mine + 1} of ${ranked.length}` : 'Leaderboard'} subtitle="XP comes from attending classes, taking tests and handing in assignments." />
      {!me?.classId ? <p className="card p-8 text-center text-sm text-gray-500">The leaderboard appears once your class is set.</p> : (
        <Panel title={`Top 10 · ${me.class?.name}`}>
          <ol className="divide-y divide-gray-100 text-sm">
            {ranked.slice(0, 10).map((s, i) => (
              <li key={s.userId} className={`flex items-center gap-3 py-2 ${s.userId === user.id ? 'font-bold text-brand-800' : 'text-gray-700'}`}>
                <span className="w-8 tabular-nums">#{i + 1}</span>
                <span className="flex-1">{s.userId === user.id ? 'You' : short(s.name)}</span>
                <span>Level {s.pulse.playerLevel}</span>
                <span className="w-20 text-right tabular-nums">{s.pulse.xp} XP</span>
              </li>
            ))}
          </ol>
        </Panel>
      )}
    </div>
  );
}
