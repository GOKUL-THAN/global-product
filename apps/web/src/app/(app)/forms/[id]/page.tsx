'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, useList } from '@/components/ui';

export default function FormDetail() {
  const { id } = useParams<{ id: string }>(); const { data: f, error, reload } = useList(() => api(`/forms/${id}`), [id]); const [err, setErr] = useState('');
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!f) return <p className="text-slate-500">Loading…</p>;
  const link = `${location.origin}/f/${f.publicToken}`;
  const status = async (s: string) => { setErr(''); try { await api(`/forms/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: s }) }); reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <Link href="/forms" className="text-sm text-indigo-600">← Forms</Link>
      <h1 className="text-2xl font-semibold">{f.name} <span className="text-base font-normal text-slate-500">{f.status}</span></h1>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2">{f.status !== 'PUBLISHED' && <button className={btn} onClick={() => status('PUBLISHED')}>Publish</button>}{f.status === 'PUBLISHED' && <button className={btn2} onClick={() => status('CLOSED')}>Stop accepting responses</button>}</div>
      {f.status === 'PUBLISHED' && <p className="rounded bg-white p-3 text-sm ring-1 ring-slate-200">Public link: <a className="break-all text-indigo-600" href={link} target="_blank" rel="noreferrer">{link}</a></p>}
      <DataTable rows={f.submissions} empty="No submissions yet" columns={[
        { header: 'Received', cell: (s: any) => new Date(s.createdAt).toLocaleString() },
        ...f.fields.map((x: any) => ({ header: x.label, cell: (s: any) => s.data[x.key] ?? '—' })),
        ...(f.createLead ? [{ header: 'Lead', cell: (s: any) => (s.leadId ? <Link className="text-indigo-600" href={`/crm/leads/${s.leadId}`}>open</Link> : 'pending') }] : [])]} />
    </div>
  );
}
