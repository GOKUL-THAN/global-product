'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { formatDate } from '@/lib/dates';

interface Row { id: string; rating: number; comment: string | null; isApproved: boolean; createdAt: string; user: { firstName: string; lastName: string }; course: { title: string } }

export default function ReviewModeration() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await apiRequest<{ reviews: Row[] }>('/api/reviews');
    if (res.ok) setRows(res.data.reviews);
    else setError(res.error);
  }, []);

  useEffect(() => { load(); }, [load]);

  const set = async (id: string, isApproved: boolean) => {
    const res = await apiRequest('/api/reviews', 'PATCH', { id, isApproved });
    if (res.ok) load();
    else setError(res.error);
  };

  return (
    <div className="max-w-5xl space-y-4">
      <div>
        <h1>Course feedback</h1>
        <p className="admin-subtitle">Ratings students gave their courses. Approved ones count in the teacher gradebook.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {rows?.length === 0 && <p className="card p-6 text-sm text-slate-500">No feedback yet.</p>}
      {rows?.map((r) => (
        <div key={r.id} className="card space-y-1 p-4 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <p className="font-bold text-slate-900">{r.course.title} · {r.rating}/5</p>
            <button type="button" onClick={() => set(r.id, !r.isApproved)} className="admin-chip">{r.isApproved ? 'Hide' : 'Approve'}</button>
          </div>
          <p className="text-slate-700">{r.comment || 'No comment'}</p>
          <p className="text-xs text-slate-500">{r.user.firstName} {r.user.lastName} · {formatDate(r.createdAt)}</p>
        </div>
      ))}
    </div>
  );
}
