'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { hm } from '@/lib/proj';
import { card, Empty, ErrorNote, Kpi, Loading, useList } from '@/components/ui';
import { formatDay } from '@/lib/format';

export default function ProjectsDashboard() {
  const { data: d, error } = useList(() => api('/projects/dashboard'), []);
  const mine = useList(() => api('/projects/tasks/mine'), []);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!d) return <Loading />;
  return (
    <div className="space-y-6"><h1 className="text-2xl font-semibold">Projects dashboard</h1>
      <section className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Kpi label="Active projects" value={d.activeProjects} /><Kpi label="My open tasks" value={d.myOpenTasks} /><Kpi label="My overdue tasks" value={d.overdueTasks} />
        <Kpi label="Hours logged this week" value={hm(d.myMinutesThisWeek)} /><Kpi label="Time awaiting my approval" value={d.pendingApprovals} /></section>
      <section className={`${card} p-4`}><h2 className="mb-2 font-medium">My tasks</h2>
        {!mine.data?.items.length ? <Empty>Nothing assigned to you.</Empty> :
          <ul className="space-y-1 text-sm">{mine.data.items.map((t: any) => <li key={t.id} className="flex flex-wrap justify-between gap-x-3"><Link className="text-accent-text" href={`/projects/${t.projectId}`}>{t.project.code} #{t.number} · {t.title}</Link><span className="text-faint">{t.status.replace('_', ' ')}{t.dueDate ? ` · due ${formatDay(t.dueDate)}` : ''}</span></li>)}</ul>}</section>
    </div>
  );
}
