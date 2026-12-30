'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { DataTable } from '@/components/ui';
import { formatDateTime } from '@/lib/format';

export default function Audit() {
  const [data, setData] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api('/admin/audit-logs?pageSize=50').then(setData).catch((e) => setErr(e.message)); }, []);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Audit log</h1>
      <DataTable rows={data?.items ?? null} loading error={err}
        columns={[{ header: 'When', cell: (l: any) => formatDateTime(l.createdAt) }, { header: 'Action', cell: (l: any) => l.action }, { header: 'User', cell: (l: any) => l.user ?? '—' }]} /></div>
  );
}
