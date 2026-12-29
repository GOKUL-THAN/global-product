'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, FormModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Reviews() {
  const isAdmin = useMe().permissions.includes('people.admin'); const list = useList<any>(() => api('/people/reviews'), []);
  const emps = useList<any>(() => (isAdmin ? api('/people/employees?pageSize=100') : Promise.resolve({ items: [] })), [isAdmin]);
  const [adding, setAdding] = useState(false); const [rate, setRate] = useState<{ id: string; kind: 'self' | 'assess' } | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Performance reviews</h1>{isAdmin && <button className={btn} onClick={() => setAdding(true)}>Open a review</button>}</div>
      {list.error && <p role="alert" className="text-red-600">{list.error}</p>}
      {list.data && !list.data.length && <p className="text-sm text-slate-500">No reviews yet.</p>}
      {(list.data ?? []).map((r: any) => <article key={r.id} className="space-y-1 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200">
        <h2 className="font-medium">{r.employee} · {r.cycle} · {r.status === 'SELF' ? 'Waiting for self-assessment' : r.status === 'MANAGER' ? 'Waiting for manager' : 'Complete'}</h2>
        <p><b>Goals:</b> {r.goals}</p>
        {r.selfRating && <p><b>Self ({r.selfRating}/5):</b> {r.selfComment}</p>}
        {r.managerRating && <p><b>Manager ({r.managerRating}/5):</b> {r.managerComment}</p>}
        {r.mine && r.status === 'SELF' && <button className={btn} onClick={() => setRate({ id: r.id, kind: 'self' })}>Assess yourself</button>}
        {r.canAssess && <button className={btn} onClick={() => setRate({ id: r.id, kind: 'assess' })}>Give manager rating</button>}
      </article>)}
      {adding && <FormModal title="Open a review" onClose={() => setAdding(false)} fields={[{ name: 'cycle', label: 'Cycle (e.g. FY26 H1)', required: true }, { name: 'employeeId', label: 'Employee', type: 'select', required: true, options: (emps.data?.items ?? []).map((e: any) => ({ value: e.id, label: e.fullName })) }, { name: 'goals', label: 'Goals', type: 'textarea', required: true }]} onSubmit={async (v) => { await post('/people/reviews', v); list.reload(); }} />}
      {rate && <FormModal title="Rating" submitLabel="Submit" onClose={() => setRate(null)} fields={[{ name: 'rating', label: 'Rating', type: 'select', required: true, options: [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) })) }, { name: 'comment', label: 'Comment', type: 'textarea', required: true }]} onSubmit={async (v) => { await post(`/people/reviews/${rate.id}/${rate.kind}`, { rating: Number(v.rating), comment: v.comment }); list.reload(); }} />}
    </div>
  );
}
