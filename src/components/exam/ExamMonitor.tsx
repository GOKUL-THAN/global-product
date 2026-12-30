'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import { apiRequest } from '@/lib/clientApi';
import { formatDateTime } from '@/lib/dates';

interface Data {
  live: { id: string; student: string; testId: string; test: string; answered: number; questions: number; violations: number; minutesLeft: number }[];
  events: { id: string; at: string; student: string; testId: string; test: string; what: string; violation: boolean }[];
}

export default function ExamMonitor({ base }: { base: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [notice, setNotice] = useState<NoticeState>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<Data>('/api/exam-monitor');
    if (res.ok) setData(res.data);
    else setNotice({ type: 'error', message: res.error });
  }, []);

  useEffect(() => {
    load();
    // Refreshes itself while the page is being looked at.
    const timer = setInterval(() => { if (!document.hidden) load(); }, 20000);
    return () => clearInterval(timer);
  }, [load]);

  const end = async (id: string, student: string) => {
    if (!window.confirm(`End ${student}'s exam now? Their saved answers will be marked.`)) return;
    const res = await apiRequest('/api/exam-monitor', 'POST', { attemptId: id });
    setNotice(res.ok ? { type: 'success', message: 'Exam ended and marked.' } : { type: 'error', message: res.error });
    load();
  };

  return (
    <div className="max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Live Exam Monitor</h1>
        <p className="text-sm text-gray-500">Who is writing now, and suspicious activity in the last 24 hours. Updates every 20 seconds.</p>
      </div>
      <Notice notice={notice} />
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[620px] text-sm">
          <thead><tr className="border-b border-gray-100 text-left text-xs uppercase text-gray-500">{['Student', 'Exam', 'Answered', 'Time left', 'Violations', ''].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-gray-100">
            {data?.live.map((a) => (
              <tr key={a.id} className={a.violations ? 'bg-red-50' : ''}>
                <td className="px-3 py-2 font-medium text-gray-900">{a.student}</td>
                <td className="px-3 py-2"><Link href={`${base}/${a.testId}/report`} className="text-brand-700 hover:underline">{a.test}</Link></td>
                <td className="px-3 py-2">{a.answered}/{a.questions}</td>
                <td className="px-3 py-2">{a.minutesLeft} min</td>
                <td className="px-3 py-2">{a.violations}</td>
                <td className="px-3 py-2"><button type="button" onClick={() => end(a.id, a.student)} className="text-xs font-semibold text-red-600 hover:underline">End now</button></td>
              </tr>
            ))}
            {!data?.live.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-500">{data ? 'Nobody is writing an exam.' : 'Loading…'}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="card p-4">
        <h2 className="font-bold text-gray-900">Activity</h2>
        <ul className="mt-2 max-h-96 divide-y divide-gray-100 overflow-y-auto text-sm">
          {data?.events.map((e) => (
            <li key={e.id} className="flex flex-wrap gap-2 py-1.5">
              <span className="text-xs text-gray-500">{formatDateTime(e.at)}</span>
              <span className={e.violation ? 'font-bold text-red-600' : 'text-gray-700'}>{e.student}: {e.what}</span>
              <Link href={`${base}/${e.testId}/report`} className="text-xs text-brand-700 hover:underline">{e.test}</Link>
            </li>
          ))}
          {data && !data.events.length && <li className="py-2 text-gray-500">Nothing to report.</li>}
        </ul>
      </div>
    </div>
  );
}
