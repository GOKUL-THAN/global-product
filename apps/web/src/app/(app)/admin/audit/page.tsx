'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export default function Audit() {
  const [data, setData] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api('/admin/audit-logs?pageSize=50').then(setData).catch((e) => setErr(e.message)); }, []);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Audit log</h1>
      {err && <p role="alert" className="text-red-600 text-sm">{err}</p>}
      <table className="w-full rounded-lg bg-white text-left text-sm ring-1 ring-slate-200"><thead className="text-slate-500"><tr><th className="p-3">When</th><th>Action</th><th>User</th></tr></thead>
        <tbody>{data?.items.map((l: any) => <tr key={l.id} className="border-t"><td className="p-3">{new Date(l.createdAt).toLocaleString()}</td><td>{l.action}</td><td>{l.user ?? '—'}</td></tr>)}</tbody></table></div>
  );
}
