'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { DataTable, useList } from '@/components/ui';

export default function Dashboards() {
  const { data, error } = useList<any[]>(() => api('/analytics/dashboards'), []);
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Dashboards</h1><Link className="text-accent-text" href="/analytics/explore">Build one from Explore →</Link></div>
      <DataTable error={error} rows={data ?? []} empty="No dashboards yet. In Explore, choose “Add to dashboard”."
        columns={[{ header: 'Name', cell: (d: any) => <Link className="text-accent-text" href={`/analytics/dashboards/${d.id}`}>{d.name}</Link> }, { header: 'Widgets', cell: (d: any) => d.widgetCount }, { header: 'Visibility', cell: (d: any) => (d.mine ? (d.shared ? 'Mine · shared' : 'Mine · private') : 'Shared with me') }]} />
    </div>
  );
}

