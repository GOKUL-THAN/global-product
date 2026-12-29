import PrintButton from '@/app/student/certificates/PrintButton';
import { formatDate } from '@/lib/dates';
import { LEVEL_LABEL } from '@/lib/pulse';
import type { getReportCard } from '@/lib/reportCard';

type Report = NonNullable<Awaited<ReturnType<typeof getReportCard>>>;

function Table({ title, head, rows }: { title: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2 text-sm font-bold text-gray-900">{title}</h3>
      {rows.length === 0 ? <p className="text-sm text-gray-500">No records yet.</p> : (
        <table className="w-full text-sm">
          <thead><tr className="border-b border-gray-200 text-left text-xs uppercase text-gray-500">{head.map((h) => <th key={h} className="py-1.5 pr-3">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row, i) => <tr key={i}>{row.map((cell, n) => <td key={n} className="py-1.5 pr-3 text-gray-700">{cell}</td>)}</tr>)}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default function ReportCard({ report }: { report: Report }) {
  const { student, courses, tests, assignments } = report;
  const { pulse } = student;
  const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n)}%`);

  return (
    <article className="card p-6">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-200 pb-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-brand-700">Global Minds Academy · Progress report</p>
          <h2 className="font-display text-xl font-bold text-gray-900">{student.name}</h2>
          <p className="text-xs text-gray-500">{[student.className, student.board, `Issued ${formatDate(new Date(), { day: 'numeric', month: 'long', year: 'numeric' })}`].filter(Boolean).join(' · ')}</p>
        </div>
        <PrintButton />
      </header>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['Overall', pulse.score === null ? '—' : `${pulse.score}/100`, LEVEL_LABEL[pulse.level]], ['Attendance', pct(pulse.attendanceRate), 'recent classes'], ['Test average', pct(pulse.testAverage), 'recent tests'], ['Overdue work', String(pulse.assignmentsOverdue), 'assignments']].map(([label, value, note]) => (
          <div key={label} className="rounded-xl border border-gray-100 p-3">
            <dt className="text-xs text-gray-500">{label}</dt>
            <dd className="font-display text-xl font-bold text-gray-900">{value}</dd>
            <dd className="text-xs text-gray-500">{note}</dd>
          </div>
        ))}
      </dl>

      <Table title="Courses" head={['Course', 'Progress', 'Status']} rows={courses.map((c) => [c.course.title, pct(c.progress), c.status])} />
      <Table title="Tests" head={['Test', 'Date', 'Score', 'Percentage']} rows={tests.map((t) => [t.test.title, formatDate(t.submittedAt ?? t.createdAt), t.scored === null ? '—' : `${t.scored}/${t.totalMarks ?? '—'}`, pct(t.percentage)])} />
      <Table title="Assignments" head={['Assignment', 'Submitted', 'Marks', 'Feedback']} rows={assignments.map((a) => [a.assignment.title, formatDate(a.submittedAt), a.marks === null ? 'Not marked' : `${a.marks}/${a.assignment.totalMarks ?? '—'}`, a.feedback ?? '—'])} />
    </article>
  );
}
