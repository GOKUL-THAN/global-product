import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { byNeed, loadPulses } from '@/lib/pulseData';
import { ownStudentWhere } from '@/lib/teacherAccess';
import { Bars, HoloPanel, Panel } from '@/components/pulse/PulseViews';
import RadarTable from '@/components/pulse/RadarTable';
import { classSummary } from '@/lib/pulseSummary';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Class Radar — Faculty Portal' };

export default async function TeacherRadarPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const students = (await loadPulses(ownStudentWhere(user))).sort(byNeed);
  const summary = classSummary(students);

  return (
    <div className="max-w-6xl space-y-6">
      <HoloPanel eyebrow="Class Radar" title="Who needs you this week" subtitle="Your students, ordered by need, with the reason and a suggested next step.">
        <dl className="grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
          {[['Students', students.length], ['Need help', summary.atRisk], ['Watch', summary.watch], ['Class pulse', summary.average ?? '—']].map(([label, value]) => (
            <div key={label as string} className="rounded-xl border border-white/10 bg-white/5 p-3">
              <dt className="text-xs text-white/60">{label}</dt>
              <dd className="font-display text-2xl font-black">{value}</dd>
            </div>
          ))}
        </dl>
      </HoloPanel>

      <Panel title="Subject heat: class average by subject, weakest first">
        {summary.subjects.length
          ? <Bars items={summary.subjects.map((s) => ({ label: s.subject, value: s.value, note: `${s.students} student${s.students > 1 ? 's' : ''}` }))} />
          : <p className="text-sm text-gray-500">Appears after your students have graded tests.</p>}
      </Panel>

      <Panel title="Early warning list"><RadarTable rows={students} /></Panel>
    </div>
  );
}
