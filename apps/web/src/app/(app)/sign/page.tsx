'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, post, upload } from '@/lib/api';
import { btn, DataTable, errMsg, inputCls, Kpi, UploadModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function SignDocuments() {
  const me = useMe(); const r = useRouter(); const canWrite = me.permissions.includes('sign.write');
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1); const [adding, setAdding] = useState(false); const [fromTemplate, setFromTemplate] = useState('');
  const [folder, setFolder] = useState('');
  const { data: folders } = useList<any>(() => (adding ? api('/workdrive/folders?pageSize=100').catch(() => null) : Promise.resolve(null)), [adding]);
  const { data: driveFiles } = useList<any>(() => (folder ? api(`/workdrive/files?folderId=${folder}&pageSize=100`) : Promise.resolve(null)), [folder]);
  const [fromDrive, setFromDrive] = useState('');
  const { data, error } = useList<any>(() => api(`/sign/documents?page=${page}&q=${encodeURIComponent(q)}${status ? `&status=${status}` : ''}`), [q, status, page]);
  const { data: sum } = useList<any>(() => api('/sign/summary'), []);
  const { data: awaiting } = useList<any[]>(() => api('/sign/awaiting-me'), []);
  const { data: templates } = useList<any>(() => api('/sign/templates'), []);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Sign documents</h1>
        {canWrite && <button className={btn} onClick={() => { setFromTemplate(''); setFromDrive(''); setFolder(''); setAdding(true); }}>New document</button>}</div>
      {awaiting && awaiting.length > 0 && (
        <div className="rounded-lg border border-warn bg-warn-soft p-4 space-y-2">
          <h2 className="text-sm font-semibold text-warn">Awaiting My Signature ({awaiting.length})</h2>
          <ul className="space-y-1 text-sm">
            {awaiting.map((a: any) => (
              <li key={a.requestId} className="flex flex-wrap items-center justify-between gap-2">
                <Link className="font-medium text-accent-text hover:underline" href={`/sign/requests/${a.requestId}`}>{a.documentTitle} — {a.subject}</Link>
                <button className="text-accent-text underline" onClick={async () => { try { const x = await post(`/sign/awaiting-me/${a.requestId}/open`); r.push(`/sign-document#token=${x.token}`); } catch (e) { alert(errMsg(e)); } }}>Sign now</button>
                <span className="text-xs text-warn">{a.expiresAt ? `Expires ${new Date(a.expiresAt).toLocaleDateString()}` : 'No expiry'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Kpi label="Documents" value={sum?.documents ?? '—'} /><Kpi label="Awaiting signature" value={sum?.pending ?? '—'} /><Kpi label="Completed" value={sum?.completed ?? '—'} /><Kpi label="Declined or expired" value={sum ? sum.declined + sum.expired : '—'} /></div>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Search documents" placeholder="Search documents" className={inputCls + ' max-w-xs'} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label="Status" className={inputCls + ' max-w-40'} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{['DRAFT', 'SENT', 'SIGNED', 'DECLINED', 'VOID'].map((s) => <option key={s}>{s}</option>)}</select>
      </div>
      <DataTable rows={data?.items ?? null} loading={!data} error={error} total={data?.total} page={page} pageSize={data?.pageSize} onPage={setPage} empty="No documents yet"
        columns={[{ header: 'Title', cell: (d: any) => <Link className="font-medium text-accent-text" href={`/sign/documents/${d.id}`}>{d.title}</Link> }, { header: 'Status', cell: (d: any) => d.status }, { header: 'Requests', cell: (d: any) => d._count.requests }, { header: 'Created', cell: (d: any) => new Date(d.createdAt).toLocaleDateString() }]} />
      {adding && <UploadModal title="New document" fileRequired={!fromTemplate && !fromDrive} onClose={() => setAdding(false)} onSubmit={async (fd) => { const d = await upload('/sign/documents', fd); r.push(`/sign/documents/${d.id}`); }}>
        <label className="block text-sm">Title *<input name="title" required maxLength={200} className={inputCls} /></label>
        <label className="block text-sm">Template<select name="templateId" className={inputCls} value={fromTemplate} onChange={(e) => setFromTemplate(e.target.value)}><option value="">None — upload a file (PDF, PNG or JPEG)</option>{templates?.items.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        {!fromTemplate && folders && <div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><label className="block text-sm">Or from WorkDrive folder<select className={inputCls} value={folder} onChange={(e) => { setFolder(e.target.value); setFromDrive(''); }}><option value="">—</option>{folders.items.map((f: any) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
          <label className="block text-sm">File<select name="workdriveFileId" className={inputCls} value={fromDrive} onChange={(e) => setFromDrive(e.target.value)}><option value="">—</option>{(driveFiles?.items ?? []).map((f: any) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label></div>}
      </UploadModal>}
    </div>
  );
}
