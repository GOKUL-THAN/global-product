'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import { apiRequest } from '@/lib/clientApi';
import { formatDateTime } from '@/lib/dates';

interface Row { id: string; name: string; status: string; scored: number | null; totalMarks: number | null; percentage: number | null; minutes: number | null; violations: number; rank: number | null; passed: boolean | null }
interface Data {
  title: string;
  summary: { assigned: number; started: number; completed: number; average: number | null; highest: number | null };
  rows: Row[];
  notStarted: string[];
  questions: { number: number; text: string; answered: number; correctPercent: number | null }[];
}
interface Detail {
  answers: { number: number; text: string; given: string; correct: string; isCorrect: boolean | null; marks: number | null; flagged: boolean }[];
  log: { at: string; ip: string | null; what: string; violation: boolean }[];
}

export default function ExamReport({ testId, base }: { testId: string; base: string }) {
  const url = `/api/teacher/tests/${testId}/report`;
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState<{ row: Row; detail: Detail } | null>(null);
  const [notice, setNotice] = useState<NoticeState>(null);

  useEffect(() => {
    apiRequest<Data>(url).then((res) => (res.ok ? setData(res.data) : setNotice({ type: 'error', message: res.error })));
  }, [url]);

  const show = async (row: Row) => {
    const res = await apiRequest<Detail>(`${url}?attemptId=${row.id}`);
    if (res.ok) setOpen({ row, detail: res.data });
    else setNotice({ type: 'error', message: res.error });
  };

  if (!data) return notice ? <Notice notice={notice} /> : <p className="text-sm text-gray-500">Loading…</p>;
  const { summary } = data;

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href={`${base}/${testId}`} className="text-xs font-semibold text-brand-700">← Exam settings</Link>
          <h1 className="text-2xl font-display font-bold text-gray-900">{data.title} · Results</h1>
        </div>
        <a href={`${url}?format=csv`} className="btn-secondary px-4 py-2 text-xs">Download spreadsheet (CSV)</a>
      </div>
      <Notice notice={notice} />
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[['Assigned', summary.assigned], ['Started', summary.started], ['Completed', summary.completed], ['Average', summary.average === null ? '—' : `${summary.average}%`], ['Highest', summary.highest === null ? '—' : `${summary.highest}%`]].map(([label, value]) => (
          <div key={label} className="card p-3 text-center"><dt className="text-xs text-gray-500">{label}</dt><dd className="text-lg font-bold text-gray-900">{value}</dd></div>
        ))}
      </dl>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="border-b border-gray-100 text-left text-xs uppercase text-gray-500">{['Rank', 'Student', 'Status', 'Score', '%', 'Minutes', 'Violations', ''].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-gray-100">
            {data.rows.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2">{r.rank ?? '—'}</td>
                <td className="px-3 py-2 font-medium text-gray-900">{r.name}</td>
                <td className="px-3 py-2">{r.status === 'IN_PROGRESS' ? 'Writing now' : r.passed === null ? 'Submitted' : r.passed ? 'Passed' : 'Not passed'}</td>
                <td className="px-3 py-2">{r.scored === null ? '—' : `${r.scored}/${r.totalMarks}`}</td>
                <td className="px-3 py-2">{r.percentage ?? '—'}</td>
                <td className="px-3 py-2">{r.minutes ?? '—'}</td>
                <td className={`px-3 py-2 ${r.violations ? 'font-bold text-red-600' : ''}`}>{r.violations}</td>
                <td className="px-3 py-2"><button type="button" onClick={() => show(r)} className="text-xs font-semibold text-brand-700 hover:underline">Answers &amp; log</button></td>
              </tr>
            ))}
            {!data.rows.length && <tr><td colSpan={8} className="px-3 py-6 text-center text-gray-500">Nobody has started yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="card space-y-3 p-4 text-sm">
          <div className="flex items-center justify-between"><h2 className="font-bold text-gray-900">{open.row.name}</h2><button type="button" onClick={() => setOpen(null)} className="text-xs font-semibold text-gray-500">Close</button></div>
          <ol className="max-h-96 divide-y divide-gray-100 overflow-y-auto">
            {open.detail.answers.map((a) => (
              <li key={a.number} className="py-2">
                <p className="text-gray-900">{a.number}. {a.text}</p>
                <p className={a.isCorrect ? 'text-emerald-700' : a.isCorrect === false ? 'text-red-600' : 'text-gray-500'}>
                  {a.given || 'Not answered'}{a.marks !== null && ` (${a.marks > 0 ? '+' : ''}${a.marks})`}{a.flagged && ' · marked for review'}
                </p>
                {a.isCorrect !== true && <p className="text-xs text-gray-500">Correct: {a.correct}</p>}
              </li>
            ))}
          </ol>
          <h3 className="font-semibold text-gray-900">Activity log</h3>
          <ul className="max-h-48 overflow-y-auto text-xs">
            {open.detail.log.map((l, i) => <li key={i} className={l.violation ? 'font-bold text-red-600' : 'text-gray-600'}>{formatDateTime(l.at)} · {l.what}{l.ip && ` · ${l.ip}`}</li>)}
          </ul>
        </div>
      )}

      {data.notStarted.length > 0 && (
        <details className="card p-4 text-sm"><summary className="cursor-pointer font-semibold text-gray-900">Not started ({data.notStarted.length})</summary><p className="mt-2 text-gray-600">{data.notStarted.join(', ')}</p></details>
      )}

      <details className="card p-4 text-sm">
        <summary className="cursor-pointer font-semibold text-gray-900">Question-by-question</summary>
        <ul className="mt-2 divide-y divide-gray-100">
          {data.questions.map((q) => <li key={q.number} className="flex justify-between gap-3 py-1.5"><span>{q.number}. {q.text.slice(0, 120)}</span><span className="shrink-0 text-gray-500">{q.correctPercent === null ? '—' : `${q.correctPercent}% correct of ${q.answered}`}</span></li>)}
        </ul>
      </details>
    </div>
  );
}
