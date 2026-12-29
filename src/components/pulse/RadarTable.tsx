import Link from 'next/link';
import type { StudentPulse } from '@/lib/pulseData';
import { intervention } from '@/lib/pulseText';
import { LevelBadge } from './PulseViews';

/** Students ordered by need, with the reason and a suggested next step. */
export default function RadarTable({ rows, recordHref }: { rows: StudentPulse[]; recordHref?: (row: StudentPulse) => string }) {
  if (!rows.length) return <p className="text-sm text-gray-500">No students to show yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-gray-100 text-left text-xs uppercase text-gray-500">
            {['Student', 'Pulse', 'Attendance', 'Tests', 'Overdue', 'Why', 'Suggested next step'].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row) => (
            <tr key={row.profileId} className="align-top">
              <td className="px-3 py-3">
                {recordHref ? <Link href={recordHref(row)} className="font-semibold text-blue-700 hover:underline">{row.name}</Link> : <span className="font-semibold text-gray-900">{row.name}</span>}
                <p className="text-xs text-gray-400">{[row.className, row.board].filter(Boolean).join(' · ')}</p>
              </td>
              <td className="px-3 py-3"><b className="mr-2 text-base text-gray-900">{row.pulse.score ?? '—'}</b><LevelBadge level={row.pulse.level} /></td>
              <td className="px-3 py-3">{row.pulse.attendanceRate === null ? '—' : `${row.pulse.attendanceRate}%`}</td>
              <td className="px-3 py-3">{row.pulse.testAverage === null ? '—' : `${row.pulse.testAverage}%`}</td>
              <td className="px-3 py-3">{row.pulse.assignmentsOverdue}</td>
              <td className="max-w-[240px] px-3 py-3 text-xs text-gray-600">{row.pulse.signals.find((s) => s.tone !== 'good')?.text ?? '—'}</td>
              <td className="max-w-[220px] px-3 py-3 text-xs font-medium text-gray-800">{intervention(row.pulse)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
