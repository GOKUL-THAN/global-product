'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { DataTable, errMsg, Kpi, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Analytics() {
  const me = useMe(); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api('/campaigns/analytics').catch((e) => { setMsg(errMsg(e)); return null; }), []);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Campaign analytics</h1>
      <div className="grid gap-4 grid-cols-1 md:grid-cols-4">
        <Kpi label="Campaigns" value={data.campaigns} />
        <Kpi label="Total sent" value={data.totalSent} />
        <Kpi label="Opened" value={data.totalOpened} />
        <Kpi label="Clicked" value={data.totalClicked} />
        <Kpi label="Bounced" value={data.totalBounced} />
        <Kpi label="Open rate" value={data.openRate + '%'} />
        <Kpi label="Click rate" value={data.clickRate + '%'} />
      </div>
      {msg && <p role="status" className="text-sm text-slate-700">{msg}</p>}
      <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500"><tr><th className="p-3">Campaign</th><th className="p-3">Status</th><th className="p-3">Sent</th><th className="p-3">Opened</th><th className="p-3">Clicked</th></tr></thead>
          <tbody>
            {data.byCampaign.map((c: any) => <tr key={c.id} className="border-t"><td className="p-3">{c.name}</td><td className="p-3">{c.status}</td><td className="p-3">{c.sent}</td><td className="p-3">{c.opened}</td><td className="p-3">{c.clicked}</td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
