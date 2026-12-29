import { redirect } from 'next/navigation';
import { Download } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { courseRatings, getGradebook, getTestAnalytics } from '@/lib/gradebook';
import { Panel } from '@/components/pulse/PulseViews';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Gradebook — Faculty Portal' };

const pct = (n: number | null) => (n === null ? '—' : `${n}%`);

export default async function GradebookPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const [rows, tests, ratings] = await Promise.all([getGradebook(user), getTestAnalytics(user), courseRatings(user)]);

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-gray-900">Gradebook &amp; Analytics</h1>
          <p className="mt-1 text-sm text-gray-500">Your students&apos; marks, and how each test went.</p>
        </div>
        <a href="/api/teacher/gradebook" className="btn-secondary px-4 py-2 text-sm"><Download className="h-4 w-4" /> Download spreadsheet (CSV)</a>
      </div>

      <Panel title={`Marks · ${rows.length} students`}>
        {!rows.length ? <p className="text-sm text-gray-500">No students yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b border-gray-100 text-left text-xs uppercase text-gray-500">{['Student', 'Attendance', 'Tests', 'Assignments', 'Overdue', 'Overall'].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r) => (
                  <tr key={r.userId}>
                    <td className="px-3 py-2 font-medium text-gray-900">{r.name}<span className="ml-2 text-xs font-normal text-gray-400">{[r.className, r.board].filter(Boolean).join(' · ')}</span></td>
                    <td className="px-3 py-2">{pct(r.attendance)}</td>
                    <td className="px-3 py-2">{pct(r.tests)}</td>
                    <td className="px-3 py-2">{pct(r.assignments)}</td>
                    <td className="px-3 py-2">{r.overdue}</td>
                    <td className="px-3 py-2 font-bold">{r.score ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Test analytics">
        {!tests.length ? <p className="text-sm text-gray-500">Appears after students submit a test.</p> : (
          <div className="space-y-4">
            {tests.map((t) => (
              <div key={t.id} className="border-b border-gray-100 pb-3 text-sm last:border-0">
                <p className="font-bold text-gray-900">{t.title}</p>
                <p className="text-gray-600">{t.attempts} attempts · average {pct(t.average)} · highest {pct(t.highest)}{t.passed !== null && ` · ${t.passed} passed`}</p>
                {t.hardest.length > 0 && (
                  <ul className="mt-1 text-xs text-gray-500">
                    {t.hardest.map((q) => <li key={q.number}>Q{q.number}: {q.wrongPercent}% wrong — {q.text.slice(0, 100)}</li>)}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>

      {ratings.length > 0 && (
        <Panel title="Course ratings">
          <ul className="space-y-1 text-sm text-gray-700">{ratings.map((r) => <li key={r.title}>{r.title}: <b>{r.rating}/5</b> from {r.count}</li>)}</ul>
        </Panel>
      )}
    </div>
  );
}
