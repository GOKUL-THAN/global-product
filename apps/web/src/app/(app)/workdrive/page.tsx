'use client';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post, upload } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inputCls, Kpi, Modal, UploadModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function WorkDrive() {
  const me = useMe(); const canWrite = me.permissions.includes('workdrive.write');
  const searchParams = useSearchParams(); const r = useRouter();
  const [folderId, setFolderId] = useState<string | null>(searchParams.get('folderId') ?? null);
  const [folderPath, setFolderPath] = useState<{ id: string; name: string }[]>([]);
  const [q, setQ] = useState(''); const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false); const [uploading, setUploading] = useState(false); const [msg, setMsg] = useState('');
  const [sharing, setSharing] = useState(false);

  useEffect(() => { setFolderId(searchParams.get('folderId') ?? null); }, [searchParams]);

  const folderQ = folderId ? `&folderId=${folderId}` : '';
  const { data: folders, error: fErr, reload: reloadFolders } = useList(() => api(`/workdrive/folders?page=${page}&pageSize=50&q=${encodeURIComponent(q)}${folderQ}`), [folderId, q, page]);
  const { data: files, error: fErr2, reload: reloadFiles } = useList(() => folderId ? api(`/workdrive/files?page=${page}&pageSize=50&q=${encodeURIComponent(q)}&folderId=${folderId}`) : Promise.resolve({ items: [], total: 0 }), [folderId, q, page]);
  // A folder reached only through a single shared file cannot itself be read, so an error here just hides the folder tools.
  const { data: current, error: currentErr, reload: reloadCurrent } = useList<any>(() => (folderId ? api(`/workdrive/folders/${folderId}`) : Promise.resolve(null)), [folderId]);
  const folder = !currentErr && current?.id === folderId ? current : null;
  const canEdit = canWrite && (!folderId || folder?.access >= 2);
  const canManage = canWrite && folder?.access >= 3;
  const { data: shared } = useList<any>(() => (folderId ? Promise.resolve(null) : api('/workdrive/shared-with-me')), [folderId]);
  const { data: people } = useList<any[]>(() => api('/workdrive/people'), []);
  const { data: shares, reload: reloadShares } = useList<any[]>(() => (folderId && canManage ? api(`/workdrive/shares?folderId=${folderId}`) : Promise.resolve([])), [folderId, canManage]);
  const who = (uid: string) => people?.find((p) => p.id === uid)?.fullName ?? uid;
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); reloadFolders(); reloadFiles(); reloadShares(); reloadCurrent(); } catch (e) { setMsg(errMsg(e)); } };

  const breadcrumb = () => {
    return <div className="flex items-center gap-1 text-xs text-slate-500 mb-2">
      <Link href="/workdrive" className="hover:text-indigo-600">WorkDrive</Link>
      {folderId && <span className="text-slate-400">›</span>}
      {folderId && <span className="font-medium">{folder?.name ?? folderPath.find((f) => f.id === folderId)?.name ?? 'Folder'}</span>}
    </div>;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">WorkDrive</h1>
        <div className="flex gap-2">
          {canEdit && <button className={btn} onClick={() => setCreating(true)}>New folder</button>}
          {canEdit && <button className={btn2} onClick={() => setUploading(true)}>Upload file</button>}
          {canManage && <button className={btn2} onClick={() => setSharing(true)}>Share folder</button>}
          {canManage && !folder.parentId && <button className={btn2} onClick={() => act(() => api(`/workdrive/folders/${folderId}`, { method: 'PATCH', body: JSON.stringify({ visibility: folder.visibility === 'ORGANIZATION' ? 'PRIVATE' : 'ORGANIZATION' }) }), 'Visibility updated')}>{folder.visibility === 'ORGANIZATION' ? 'Make private' : 'Make team folder'}</button>}
        </div></div>
      {breadcrumb()}
      <div className="flex gap-2"><input aria-label="Search files and folders" placeholder="Search files and folders" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} /></div>
      {msg && <p role="status" className="text-sm text-slate-700">{msg}</p>}
      <div className="grid gap-3 grid-cols-1 md:grid-cols-4">
        <Kpi label="Folders" value={folders?.items.length ?? 0} /> <Kpi label="Files" value={files?.items.length ?? 0} />
        <Kpi label="Total items" value={(folders?.items.length ?? 0) + (files?.items.length ?? 0)} />
      </div>
      <div className="rounded-lg bg-white ring-1 ring-slate-200 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500"><tr><th className="p-3 font-medium">Type</th><th className="p-3 font-medium">Name</th><th className="p-3 font-medium">Versions</th><th className="p-3 font-medium">Size</th><th className="p-3 font-medium">Updated</th></tr></thead>
          <tbody>
            {folders?.items.map((f: any) => (
              <tr key={f.id} className="border-t hover:bg-slate-50">
                <td className="p-3"><span className="text-indigo-600">📁</span></td>
                <td className="p-3"><Link className="text-indigo-600 font-medium" href={`/workdrive?folderId=${encodeURIComponent(f.id)}`}>{f.name}</Link></td>
                <td className="p-3">—</td><td className="p-3">—</td><td className="p-3 text-slate-500 text-xs">{new Date(f.updatedAt).toLocaleDateString()}</td>
              </tr>
            ))}
            {files?.items.map((f: any) => (
              <tr key={f.id} className="border-t hover:bg-slate-50">
                <td className="p-3"><span className="text-slate-600">📄</span></td>
                <td className="p-3"><Link className="text-indigo-600 font-medium" href={`/workdrive/files/${f.id}`}>{f.name}</Link></td>
                <td className="p-3">{f.versions?.length ?? 1}</td><td className="p-3">{(f.sizeBytes / 1024).toFixed(1)} KB</td><td className="p-3 text-slate-500 text-xs">{new Date(f.updatedAt).toLocaleDateString()}</td>
              </tr>
            ))}
            {!folders?.items.length && !files?.items.length && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No items yet</td></tr>}
          </tbody>
        </table>
      </div>
      {canManage && !!shares?.length && <div className="rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200">
        <h2 className="font-semibold">Folder shared with</h2>
        <ul>{shares.map((s) => <li key={s.id} className="flex justify-between py-1"><span>{who(s.sharedWithId)} · {s.role}</span>
          <button className="text-red-600" onClick={() => act(() => api(`/workdrive/shares/${s.id}`, { method: 'DELETE' }), 'Access removed')}>Remove</button></li>)}</ul>
      </div>}
      {!folderId && !!(shared?.folders.length || shared?.files.length) && <div className="rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200">
        <h2 className="font-semibold">Shared with me</h2>
        <ul>
          {shared.folders.map((f: any) => <li key={f.id} className="py-1">📁 <Link className="text-indigo-600" href={`/workdrive?folderId=${f.id}`}>{f.name}</Link></li>)}
          {shared.files.map((f: any) => <li key={f.id} className="py-1">📄 <Link className="text-indigo-600" href={`/workdrive/files/${f.id}`}>{f.name}</Link></li>)}
        </ul>
      </div>}
      {sharing && folderId && <FormModal title="Share folder" onClose={() => setSharing(false)} onSubmit={async (v) => { await post('/workdrive/shares', { ...v, folderId }); setMsg('Share saved'); reloadShares(); }}
        fields={[{ name: 'sharedWithId', label: 'Person', type: 'select', required: true, options: (people ?? []).map((p) => ({ value: p.id, label: `${p.fullName} (${p.email})` })) }, { name: 'role', label: 'Role', type: 'select', options: [{ value: 'VIEWER', label: 'Viewer' }, { value: 'EDITOR', label: 'Editor' }] }]} />}
      {creating && <FormModal title="New folder" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/workdrive/folders', { ...v, parentId: folderId || undefined }); reloadFolders(); reloadFiles(); }}
        fields={[{ name: 'name', label: 'Folder name', required: true }, ...(folderId ? [] : [{ name: 'visibility', label: 'Who can see it (default: only you)', type: 'select' as const, options: [{ value: 'PRIVATE', label: 'Only me and people I share with' }, { value: 'ORGANIZATION', label: 'Everyone with WorkDrive (team folder)' }] }])]} />}
      {uploading && (folderId
        ? <UploadModal title="Upload file" onClose={() => setUploading(false)} onSubmit={async (fd) => { fd.set('folderId', folderId); await upload('/workdrive/files/upload', fd); reloadFiles(); }} />
        : <Modal title="Upload file" onClose={() => setUploading(false)}><p className="text-sm">Open a folder first, then upload into it.</p></Modal>)}
    </div>
  );
}
