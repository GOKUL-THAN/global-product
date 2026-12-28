'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { formatDateTime } from '@/lib/dates';

interface Row {
  id: string;
  startedAt: string;
  status: string;
  percentage: number | null;
  violations: number;
  sessions: number;
  networks: number;
  user: { name: string };
  test: { title: string };
}

export default function IntegrityReport() {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    apiRequest<{ attempts: Row[] }>('/api/teacher/exam-integrity').then((res) => setRows(res.ok ? res.data.attempts : []));
  }, []);

  if (!rows) return null;
  return (
    <div className="card p-5 space-y-3">
      <h2 className="font-display font-bold text-sm text-gray-900">Exam Conduct Report</h2>
      <p className="text-xs text-gray-500">Attempts where a student left the exam screen, or opened the test more than once.</p>
      <div className="divide-y divide-gray-100">
        {rows.length === 0 && <p className="py-3 text-sm text-gray-500">Nothing to report.</p>}
        {rows.map((r) => (
          <div key={r.id} className="py-3 flex flex-wrap justify-between gap-2 text-sm">
            <div>
              <p className="font-semibold text-gray-900">{r.user.name}</p>
              <p className="text-xs text-gray-500">{r.test.title} · {formatDateTime(r.startedAt)}{r.percentage !== null ? ` · ${r.percentage}%` : ''}</p>
            </div>
            <p className={`text-xs font-semibold ${r.violations ? 'text-red-700' : 'text-amber-700'}`}>
              {r.violations} {r.violations === 1 ? 'violation' : 'violations'}{r.sessions > 1 ? ` · opened ${r.sessions} times` : ''}{r.networks > 1 ? ` · ${r.networks} networks` : ''}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
