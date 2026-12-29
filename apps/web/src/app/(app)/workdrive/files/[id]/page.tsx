'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, upload } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, Kpi, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { downloadFile } from '@/lib/download';
import { ShareModal, useShareTargets } from '@/components/drive-share';
import { FilePreview } from '@/components/file-preview';
import { FileLinks } from '@/components/file-links';

function NewVersion({ folderId, name, onDone, onError }: { folderId: string; name: string; onDone: () => void; onError: (m: string) => void }) {
  return <label className="block text-sm">Upload a new version<input type="file" className="mt-1 block text-sm" onChange={async (e) => {
    const input = e.currentTarget; const file = input.files?.[0]; if (!file) return;
    const fd = new FormData(); fd.set('folderId', folderId); fd.set('name', name); fd.set('file', file);
    try { await upload('/workdrive/files/upload', fd); onDone(); } catch (x) { onError(errMsg(x)); } finally { input.value = ''; }
  }} /></label>;
}

export default function FilePage() {
  const { id } = useParams<{ id: string }>(); const r = useRouter();
  const me = useMe(); const canWrite = me.permissions.includes('workdrive.write');
  const { data, error, reload } = useList(() => api(`/workdrive/files/${id}`), [id]);
  const canEdit = canWrite && data?.access >= 2; const canManage = canWrite && data?.access >= 3;
  const { data: shares, reload: reloadShares } = useList<any[]>(() => (canManage ? api(`/workdrive/shares?fileId=${id}`) : Promise.resolve([])), [id, canManage]);
  const targets = useShareTargets(!!canManage); const who = targets.person;
  const { data: activity, reload: reloadActivity } = useList(() => api(`/workdrive/activity?fileId=${id}`), [id]);
  const [sharing, setSharing] = useState(false); const [msg, setMsg] = useState('');
  const [cmp, setCmp] = useState({ from: '', to: '' }); const [diff, setDiff] = useState<any>(null);
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading…</p>;
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); reload(); reloadShares(); reloadActivity(); } catch (e) { setMsg(errMsg(e)); } };
  const onDeleteFile = async () => { setMsg(''); try { await api(`/workdrive/files/${id}`, { method: 'DELETE' }); r.push('/workdrive'); } catch (e) { setMsg(errMsg(e)); } };
  const shareCols = [{ header: 'Shared with', cell: (s: any) => targets.who(s) }, { header: 'Role', cell: (s: any) => s.role }, { header: 'By', cell: (s: any) => (s.sharedById ? who(s.sharedById) : '-') }];
  const activityCols = [{ header: 'Action', cell: (a: any) => a.action }, { header: 'User', cell: (a: any) => (a.userId ? who(a.userId) : '-') }, { header: 'At', cell: (a: any) => new Date(a.createdAt).toLocaleString() }];
  return (
    <div className="space-y-6">
      <Link href="/workdrive" className="text-sm text-indigo-600">← WorkDrive</Link>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{data.name}</h1>
        <div className="flex gap-2">
          <button className={btn} onClick={() => act(() => downloadFile(`/workdrive/files/${id}/download`, data.name), 'Download started')}>Download</button>
          {canManage && <button className={btn2} onClick={() => setSharing(true)}>Share</button>}
          {canManage && <button className="text-red-600" onClick={() => confirm('Delete this file?') && onDeleteFile()}>Delete</button>}
        </div></div>
      {msg && <p role="status" className="text-sm text-slate-700">{msg}</p>}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-4">
        <Kpi label="Size" value={(data.sizeBytes / 1024).toFixed(1) + ' KB'} /> <Kpi label="Versions" value={data.versions?.length ?? 1} />
        <Kpi label="MIME type" value={data.mimeType} /> {canManage && <Kpi label="Shares" value={shares?.length ?? 0} />}
      </div>
      <div className="grid gap-x-8 gap-y-3 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200 md:grid-cols-3">
        <div><dt className="text-xs text-slate-500">Folder</dt><dd className="text-sm">{data.folderId}</dd></div>
        <div><dt className="text-xs text-slate-500">Current version</dt><dd className="text-sm">{data.currentVersionId ?? '—'}</dd></div>
        <div><dt className="text-xs text-slate-500">Created</dt><dd className="text-sm text-slate-500 text-xs">{new Date(data.createdAt).toLocaleString()}</dd></div>
      </div>
      <FilePreview path={`/workdrive/files/${id}/download`} mimeType={data.mimeType} name={data.name} />
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Versions</h3>
        <DataTable rows={data.versions ?? []} pageSize={10} empty="No versions"
          columns={[{ header: 'Version', cell: (v: any) => v.versionNo }, { header: 'Size (KB)', cell: (v: any) => (Number(v.sizeBytes) / 1024).toFixed(1) }, { header: 'MIME', cell: (v: any) => v.mimeType }, { header: 'Uploaded', cell: (v: any) => new Date(v.createdAt).toLocaleString() }, { header: '', cell: (v: any) => <button className="text-indigo-600" onClick={() => act(() => downloadFile(`/workdrive/files/${id}/download?versionId=${v.id}`, data.name), 'Download started')}>Download v{v.versionNo}</button> }]} />
        {(data.versions?.length ?? 0) > 1 && <div className="flex flex-wrap items-center gap-2 text-sm">Compare
          {(['from', 'to'] as const).map((k) => <select key={k} aria-label={`Compare ${k}`} value={cmp[k]} onChange={(e) => setCmp({ ...cmp, [k]: e.target.value })} className="rounded border border-slate-300 p-1"><option value="">{k}…</option>{data.versions.map((v: any) => <option key={v.id} value={v.id}>v{v.versionNo}</option>)}</select>)}
          <button className={btn2} disabled={!cmp.from || !cmp.to} onClick={async () => { setMsg(''); setDiff(null); try { setDiff(await api(`/workdrive/files/${id}/compare?from=${cmp.from}&to=${cmp.to}`)); } catch (e) { setMsg(errMsg(e)); } }}>Show differences</button></div>}
        {diff && <div><p className="text-sm">v{diff.from} → v{diff.to}: {diff.added} lines added, {diff.removed} removed</p><pre className="max-h-96 overflow-auto rounded bg-white p-3 text-xs ring-1 ring-slate-200">{diff.lines.map((l: any, i: number) => <div key={i} className={l.type === 'added' ? 'bg-green-100' : l.type === 'removed' ? 'bg-red-100' : ''}>{l.type === 'added' ? '+ ' : l.type === 'removed' ? '- ' : '  '}{l.text}</div>)}</pre></div>}
        {canEdit && <NewVersion folderId={data.folderId} name={data.name} onDone={() => { setMsg('New version uploaded'); reload(); reloadActivity(); }} onError={setMsg} />}
      </div>
      {canManage && <div className="space-y-2">
        <h3 className="text-sm font-semibold">Shares</h3>
        <DataTable rows={shares ?? []} pageSize={10} empty="No shares" columns={[...shareCols, { header: '', cell: (s: any) => <button className="text-red-600" onClick={() => act(() => api(`/workdrive/shares/${s.id}`, { method: 'DELETE' }), 'Access removed')}>Remove</button> }]} />
      </div>}
      {canManage && <FileLinks fileId={id} />}
      {sharing && <ShareModal title="Share file" target={{ fileId: id }} options={targets.options} onClose={() => setSharing(false)} onDone={() => { setMsg('Share saved'); reloadShares(); reloadActivity(); }} />}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Activity</h3>
        <DataTable rows={activity?.items ?? []} pageSize={10} empty="No activity" columns={activityCols} />
      </div>
    </div>
  );
}
