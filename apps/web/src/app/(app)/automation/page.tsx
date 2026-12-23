'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn, DataTable, useList } from '@/components/ui';
import { FlowBuilder } from '@/components/flow-builder';
import { useMe } from '@/lib/me';

export default function Flows() {
  const canWrite = useMe().permissions.includes('automation.write'); const [creating, setCreating] = useState(false);
  const list = useList(() => api('/automation/flows'), []);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Flows</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New flow</button>}</div>
      <p className="text-sm text-slate-600">When something happens in one product, do something in another. A flow runs with its owner&apos;s access.</p>
      <DataTable rows={list.data} error={list.error} loading empty="No flows yet" columns={[
        { header: 'Name', cell: (f: any) => <Link className="text-indigo-600" href={`/automation/${f.id}`}>{f.name}</Link> }, { header: 'When', cell: (f: any) => f.triggerLabel }, { header: 'Owner', cell: (f: any) => f.owner },
        { header: 'State', cell: (f: any) => (f.isActive ? 'On' : 'Off') }, { header: 'Succeeded', cell: (f: any) => f.succeeded }, { header: 'Failed', cell: (f: any) => f.failed }]} />
      {creating && <FlowBuilder onClose={() => setCreating(false)} onSaved={(f) => location.assign(`/automation/${f.id}`)} />}
    </div>
  );
}
