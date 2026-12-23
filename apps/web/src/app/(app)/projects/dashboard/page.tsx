'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { hm } from '@/lib/proj';
import { Kpi, useList } from '@/components/ui';

export default function ProjectsDashboard() {
  const { data: d, error } = useList(() => api('/projects/dashboard'), []);
  const mine = useList(() => api('/projects/tasks/mine'), []);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!d) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-6"><h1 className="text-2xl font-semibold">Projects dashboard</h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Kpi label="Active projects" value={d.activeProjects} /><Kpi label="My open tasks" value={d.myOpenTasks} /><Kpi label="My overdue tasks" value={d.overdueTasks} />
        <Kpi label="Hours logged this week" value={hm(d.myMinutesThisWeek)} /><Kpi label="Time awaiting my approval" value={d.pendingApprovals} /></section>
      <section className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><h2 className="mb-2 font-medium">My tasks</h2>
        {!mine.data?.items.length ? <p className="text-sm text-slate-500">Nothing assigned to you.</p> :
          <ul className="space-y-1 text-sm">{mine.data.items.map((t: any) => <li key={t.id} className="flex justify-between"><Link className="text-indigo-600" href={`/projects/${t.projectId}`}>{t.project.code} #{t.number} · {t.title}</Link><span className="text-slate-500">{t.status.replace('_', ' ')}{t.dueDate ? ` · due ${t.dueDate.slice(0, 10)}` : ''}</span></li>)}</ul>}</section>
    </div>
  );
}
