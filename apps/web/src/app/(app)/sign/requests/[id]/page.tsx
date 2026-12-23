'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function SignRequest() {
  const { id } = useParams<{ id: string }>();
  const me = useMe(); const canWrite = me.permissions.includes('sign.write');
  const { data: req, error, reload } = useList<any>(() => api(`/sign/requests/${id}`), [id]);
  const [msg, setMsg] = useState('');
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!req) return <p className="text-slate-500">Loading…</p>;
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); reload(); } catch (e) { setMsg(errMsg(e)); } };
  const certificate = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(req, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `signature-record-${id}.json`; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-4">
      <Link href={`/sign/documents/${req.documentId}`} className="text-sm text-indigo-600">← {req.document.title}</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{req.title} <span className="rounded bg-slate-100 px-2 py-0.5 align-middle text-xs">{req.status}</span></h1>
        <div className="flex gap-2">
          {canWrite && req.status === 'SENT' && <button className={btn} onClick={() => act(() => post(`/sign/requests/${id}/remind`), 'A new link was emailed')}>Send reminder</button>}
          <button className={btn2} onClick={() => act(async () => reload(), 'Refreshed')}>Refresh</button>
          <button className={btn2} onClick={certificate}>Download record</button>
          {canWrite && req.status === 'SENT' && <button className="text-red-600" onClick={() => confirm('Cancel this request?') && act(() => post(`/sign/requests/${id}/cancel`), 'Request cancelled')}>Cancel request</button>}
        </div>
      </div>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      <p className="break-all text-xs text-slate-500">Document SHA-256: {req.documentSha256}{req.expiresAt && ` · expires ${new Date(req.expiresAt).toLocaleDateString()}`}</p>
      <h2 className="font-semibold">Signers</h2>
      <DataTable rows={req.signatures} columns={[
        { header: '#', cell: (s: any) => s.order }, { header: 'Signer', cell: (s: any) => (s.signatoryName ? `${s.signatoryName} <${s.signatoryEmail}>` : s.signatoryEmail) }, { header: 'Status', cell: (s: any) => s.status },
        { header: 'Signature', cell: (s: any) => !s.signatureData ? '—' : s.signatureType === 'DRAWN' ? <img alt={`Signature of ${s.signatoryName}`} src={s.signatureData} className="h-10" /> : <span className="font-serif text-lg italic">{s.signatureData}</span> },
        { header: 'Signed at', cell: (s: any) => (s.signedAt ? `${new Date(s.signedAt).toLocaleString()} from ${s.ipAddress}` : '—') }]} />
      <h2 className="font-semibold">Audit trail</h2>
      <DataTable rows={req.events} columns={[{ header: 'When', cell: (e: any) => new Date(e.createdAt).toLocaleString() }, { header: 'Event', cell: (e: any) => e.action }, { header: 'Who', cell: (e: any) => e.meta?.email ?? e.meta?.to ?? req.signatures.find((s: any) => s.id === e.signatureId)?.signatoryEmail ?? '—' }, { header: 'IP', cell: (e: any) => e.ipAddress ?? '—' }]} />
    </div>
  );
}
