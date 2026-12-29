import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Flame, Trophy, Zap } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { loadPulses } from '@/lib/pulseData';
import { Bars, Forecast, HoloPanel, LevelBadge, Panel, ScoreOrb, SignalList, SkillRadar } from '@/components/pulse/PulseViews';
import VoiceBriefing from '@/components/pulse/VoiceBriefing';
import FocusMode from '@/components/pulse/FocusMode';
import WhatIf from '@/components/pulse/WhatIf';
import { briefing, missions } from '@/lib/pulseText';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Learning Pulse — Student Portal' };

export default async function StudentPulsePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const [mine] = await loadPulses({ userId: user.id }, 1);

  if (!mine) {
    return <div className="max-w-5xl"><HoloPanel eyebrow="Learning Pulse" title="Your pulse is not ready yet" subtitle="Your student profile is still being set up." /></div>;
  }
  const { pulse } = mine;

  return (
    <div className="max-w-6xl space-y-6">
      <HoloPanel eyebrow="Learning Pulse" title={`${user.firstName}, here is where you stand`} subtitle="Worked out from your attendance, tests, assignments and course progress.">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <ScoreOrb score={pulse.score} level={pulse.level} />
          <div className="space-y-3">
            <LevelBadge level={pulse.level} />
            <div className="flex flex-wrap gap-4 text-sm">
              <span className="flex items-center gap-1.5"><Trophy className="h-4 w-4 text-cyan-300" aria-hidden="true" /> Level {pulse.playerLevel}</span>
              <span className="flex items-center gap-1.5"><Zap className="h-4 w-4 text-cyan-300" aria-hidden="true" /> {pulse.xp} XP</span>
              <span className="flex items-center gap-1.5"><Flame className="h-4 w-4 text-cyan-300" aria-hidden="true" /> {pulse.streak}-day streak</span>
            </div>
            <div className="h-1.5 w-56 overflow-hidden rounded-full bg-white/15" role="img" aria-label={`${pulse.levelProgress}% of the way to level ${pulse.playerLevel + 1}`}>
              <div className="h-full bg-cyan-300" style={{ width: `${pulse.levelProgress}%` }} />
            </div>
            <VoiceBriefing text={briefing(user.firstName, pulse)} />
          </div>
        </div>
      </HoloPanel>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Today's missions" className="lg:col-span-2">
          <ul className="space-y-2">
            {missions(pulse).map((mission) => (
              <li key={mission.title}>
                <Link href={mission.href} className="flex items-center gap-3 rounded-xl border border-gray-100 bg-slate-50 p-3 hover:border-brand-300">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-gray-900">{mission.title}</span>
                    <span className="block text-xs text-gray-500">{mission.detail}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Focus mode"><FocusMode /></Panel>
        <Panel title="Skill radar"><SkillRadar mastery={pulse.mastery} /></Panel>
        <Panel title="Score forecast"><Forecast pulse={pulse} /></Panel>
        <Panel title="What builds your pulse"><Bars items={pulse.factors.map((f) => ({ label: f.label, value: f.value, note: `weight ${f.weight}%` }))} /></Panel>
        <Panel title="What-if simulator" className="lg:col-span-2"><WhatIf factors={pulse.factors} /></Panel>
        <Panel title="Signals"><SignalList signals={pulse.signals} /></Panel>
      </div>
    </div>
  );
}
