import Link from 'next/link';
import { redirect } from 'next/navigation';
import { MessageSquare } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { loadPulses } from '@/lib/pulseData';
import { Bars, Forecast, HoloPanel, LevelBadge, Panel, ScoreOrb, SignalList, SkillRadar } from '@/components/pulse/PulseViews';
import VoiceBriefing from '@/components/pulse/VoiceBriefing';
import NoChildren from '../NoChildren';
import { briefing, parentTips } from '@/lib/pulseText';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Child Pulse — Parent Portal' };

export default async function ParentPulsePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  // Only children who have approved the link.
  const children = await loadPulses({ parentLinks: { some: { verified: true, parent: { userId: user.id } } } });

  return (
    <div className="max-w-6xl space-y-6">
      <HoloPanel eyebrow="Child Pulse" title="How your child is doing, at a glance" subtitle="Early warnings and a spoken weekly briefing, worked out from attendance, tests and assignments." />

      {!children.length && <NoChildren />}

      {children.map((child) => {
        const { pulse } = child;
        const first = child.name.split(' ')[0];
        return (
          <section key={child.profileId} className="space-y-4">
            <div className="holo relative overflow-hidden rounded-2xl p-5 text-white">
              <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
                <ScoreOrb score={pulse.score} level={pulse.level} />
                <div className="min-w-0 space-y-2">
                  <h2 className="font-display text-xl font-bold">{child.name}</h2>
                  <LevelBadge level={pulse.level} />
                  <p className="max-w-2xl text-sm text-white/80">{briefing(first, pulse)}</p>
                  <VoiceBriefing text={briefing(first, pulse)} />
                </div>
              </div>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <Panel title="Early warnings"><SignalList signals={pulse.signals} /></Panel>
              <Panel title="Talk about it tonight">
                <ul className="list-disc space-y-2 pl-4 text-sm text-gray-700">
                  {parentTips(first, pulse).map((tip) => <li key={tip}>{tip}</li>)}
                </ul>
                <Link href="/parent/settings" className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-brand-700 hover:underline">
                  <MessageSquare className="h-4 w-4" aria-hidden="true" /> Message the faculty
                </Link>
              </Panel>
              <Panel title="Score forecast"><Forecast pulse={pulse} /></Panel>
              <Panel title="Skill radar"><SkillRadar mastery={pulse.mastery} /></Panel>
              <Panel title="What builds the pulse" className="lg:col-span-2"><Bars items={pulse.factors.map((f) => ({ label: f.label, value: f.value }))} /></Panel>
            </div>
          </section>
        );
      })}
    </div>
  );
}
