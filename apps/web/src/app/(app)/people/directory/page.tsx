'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn2, DataTable, inputCls, useList } from '@/components/ui';

interface DirEmp {
  id: string;
  fullName: string;
  designation?: string | null;
  department?: string | null;
  manager?: string | null;
  email: string;
  workLocation?: string | null;
}

function OrgNode({ node, byManager, depth = 0 }: { node: DirEmp; byManager: Map<string, DirEmp[]>; depth?: number }) {
  const reports = byManager.get(node.fullName) ?? [];
  return (
    <div className={depth > 0 ? 'ml-6 border-l border-slate-200 pl-4 mt-2' : 'mt-2'}>
      <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200 inline-block min-w-[220px]">
        <p className="font-medium text-sm text-slate-900">{node.fullName}</p>
        <p className="text-xs text-slate-500">{[node.designation, node.department].filter(Boolean).join(' · ') || 'Employee'}</p>
      </div>
      {reports.map((r) => (
        <OrgNode key={r.id} node={r} byManager={byManager} depth={depth + 1} />
      ))}
    </div>
  );
}

export default function Directory() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'table' | 'org'>('table');
  const { data, error } = useList(() => api(`/people/directory?page=${page}&pageSize=${view === 'org' ? 100 : 20}&q=${encodeURIComponent(q)}`), [q, page, view]);

  const items: DirEmp[] = data?.items ?? [];
  const names = new Set(items.map((e) => e.fullName));
  const byManager = new Map<string, DirEmp[]>();
  const roots: DirEmp[] = [];
  if (view === 'org') {
    for (const e of items) {
      if (e.manager && names.has(e.manager) && e.manager !== e.fullName) {
        const list = byManager.get(e.manager) ?? [];
        list.push(e);
        byManager.set(e.manager, list);
      } else {
        roots.push(e);
      }
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Directory</h1>
        <div className="flex gap-2">
          <button className={view === 'table' ? btn2 + ' bg-slate-100 font-medium' : btn2} onClick={() => setView('table')}>Table</button>
          <button className={view === 'org' ? btn2 + ' bg-slate-100 font-medium' : btn2} onClick={() => setView('org')}>Org Chart</button>
        </div>
      </div>
      <input aria-label="Search" placeholder="Search name or designation" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
      {view === 'table' ? (
        <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={20} onPage={setPage}
          columns={[{ header: 'Name', cell: (e: any) => e.fullName }, { header: 'Designation', cell: (e: any) => e.designation ?? '—' }, { header: 'Department', cell: (e: any) => e.department ?? '—' }, { header: 'Reports to', cell: (e: any) => e.manager ?? '—' }, { header: 'Email', cell: (e: any) => e.email }, { header: 'Location', cell: (e: any) => e.workLocation ?? '—' }]} />
      ) : (
        <div className="space-y-3 overflow-x-auto pb-4">
          {error ? <p role="alert" className="text-red-600">{error}</p> : roots.length === 0 ? <p className="text-sm text-slate-500">No employees found.</p> : roots.map((r) => <OrgNode key={r.id} node={r} byManager={byManager} />)}
        </div>
      )}
    </div>
  );
}
