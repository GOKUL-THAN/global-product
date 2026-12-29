'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export default function ClientProject() {
  const { token } = useParams<{ token: string }>(); const [p, setP] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api(`/public/projects/${token}`, { auth: false }).then(setP).catch((e) => setErr(e.message)); }, [token]);
  if (err) return <main className="p-8 text-center text-red-600" role="alert">{err}</main>;
  if (!p) return <main className="p-8 text-center text-slate-500">Loading…</main>;
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <div><p className="text-sm text-slate-500">{p.company}</p><h1 className="text-2xl font-semibold">{p.name}</h1><p className="text-sm">{p.status.replace('_', ' ')}{p.endDate ? ` · target ${p.endDate.slice(0, 10)}` : ''}</p></div>
      <section><h2 className="mb-2 font-medium">Milestones</h2><ul className="space-y-1 text-sm">{p.milestones.map((m: any) => <li key={m.name} className="rounded bg-white p-3 ring-1 ring-slate-200"><b>{m.name}</b> · {m.status === 'COMPLETED' ? 'Completed' : 'In progress'}{m.total ? ` · ${m.done}/${m.total} tasks` : ''}{m.dueDate ? ` · due ${m.dueDate.slice(0, 10)}` : ''}</li>)}{!p.milestones.length && <li className="text-slate-500">No milestones yet.</li>}</ul></section>
      <section><h2 className="mb-1 font-medium">Tasks</h2><p className="text-sm">{p.tasks.map((t: any) => `${t.status.replace('_', ' ').toLowerCase()}: ${t.count}`).join(' · ') || 'None yet.'}</p></section>
    </main>
  );
}
