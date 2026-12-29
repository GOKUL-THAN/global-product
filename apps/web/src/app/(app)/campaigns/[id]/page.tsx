'use client';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, Kpi, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function CampaignDetail() {
  const { id } = useParams<{ id: string }>(); const r = useRouter();
  const me = useMe(); const canWrite = me.permissions.includes('campaigns.write');
  const { data, error, reload } = useList(() => api(`/campaigns/${id}`), [id]);
  const [sending, setSending] = useState(false); const [msg, setMsg] = useState('');
  if (error) return <p role="alert" className="text-danger">{error}</p>;
  if (!data) return <p className="text-faint">Loading…</p>;
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); reload(); } catch (e) { setMsg(errMsg(e)); } };
  const statusColor: Record<string, string> = { DRAFT: 'bg-subtle text-muted', SCHEDULED: 'bg-accent-soft text-accent-text', SENDING: 'bg-warn-soft text-warn', COMPLETED: 'bg-success-soft text-success', PAUSED: 'bg-warn-soft text-warn', CANCELLED: 'bg-danger-soft text-danger' };
  return (
    <div className="space-y-6">
      <Link href="/campaigns" className="text-sm text-accent-text">← Campaigns</Link>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{data.name}</h1>
        <span className={`text-xs rounded px-2 py-0.5 font-medium ${statusColor[data.status] ?? 'bg-subtle text-muted'}`}>{data.status}</span>
        {canWrite && <div className="flex gap-2">
          {(data.status === 'DRAFT' || data.status === 'SCHEDULED' || data.status === 'PAUSED') && <button className={btn} disabled={sending} onClick={async () => { setSending(true); try { await post(`/campaigns/${id}/send`, {}); setMsg('Campaign processed. No SMTP server is configured yet, so messages are written to the server log and not delivered.'); reload(); } catch (e) { setMsg(errMsg(e)); } finally { setSending(false); } }}>Send now</button>}
          <button className={btn2} onClick={() => confirm('Delete this campaign?') && (async () => { await api(`/campaigns/${id}`, { method: 'DELETE' }); setMsg('Campaign deleted'); r.push('/campaigns'); })()}>Delete</button>
        </div>}</div>
      {msg && <p role="status" className="text-sm text-fg">{msg}</p>}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-4">
        <Kpi label="Sent" value={data.sentCount} /> <Kpi label="Opened" value={data.openCount} /> <Kpi label="Clicked" value={data.clickCount} />
        <Kpi label="Open rate" value={data.sentCount ? Math.round((data.openCount / data.sentCount) * 1000) / 10 + '%' : '—'} />
      </div>
      <div className="grid gap-x-8 gap-y-3 rounded-lg bg-surface p-4 text-sm ring-1 ring-line md:grid-cols-3">
        <div><dt className="text-xs text-faint">Subject</dt><dd className="text-sm">{data.subject}</dd></div>
        <div><dt className="text-xs text-faint">From</dt><dd className="text-sm">{data.fromName} &lt;{data.fromEmail}&gt;</dd></div>
        <div><dt className="text-xs text-faint">Template</dt><dd className="text-sm">{data.template?.name ?? '—'}</dd></div>
        <div><dt className="text-xs text-faint">Segment</dt><dd className="text-sm">{data.segment?.name ?? '—'}</dd></div>
        <div><dt className="text-xs text-faint">Scheduled at</dt><dd className="text-sm">{data.scheduledAt ?? '—'}</dd></div>
        <div><dt className="text-xs text-faint">Sent at</dt><dd className="text-sm">{data.sentAt ?? '—'}</dd></div>
      </div>
      {data.variants?.length > 0 && <div className="space-y-2"><h3 className="text-sm font-semibold">A/B result</h3><DataTable rows={data.variants.map((v: any) => ({ ...v, id: v.variant }))} columns={[{ header: 'Version', cell: (v: any) => v.variant }, { header: 'Subject', cell: (v: any) => v.subject }, { header: 'Sent', cell: (v: any) => v.sent }, { header: 'Opened', cell: (v: any) => v.opened }, { header: 'Clicked', cell: (v: any) => v.clicked }]} /></div>}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Events by type</h3>
        <DataTable rows={data.events ?? []} pageSize={50} empty="No events yet"
          columns={[{ header: 'Type', cell: (e: any) => e.type }, { header: 'Contact', cell: (e: any) => e.contactId ?? '—' }, { header: 'At', cell: (e: any) => new Date(e.createdAt).toLocaleString() }]} />
      </div>
    </div>
  );
}