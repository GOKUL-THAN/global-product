'use client';
import { useState } from 'react';
import { api, upload } from '@/lib/api';
import { errMsg, useList } from '@/components/ui';
import { downloadFile } from '@/lib/download';

export function TaskFiles({ taskId }: { taskId: string }) {
  const files = useList<any>(() => api(`/projects/tasks/${taskId}/files`), [taskId]);
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); files.reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-1">
      <ul>{(files.data?.items ?? []).map((f: any) => <li key={f.id} className="flex justify-between gap-2">
        <button className="truncate text-indigo-600" onClick={() => run(() => downloadFile(`/projects/files/${f.id}/download`, f.name))}>{f.name}</button>
        <button className="text-red-600" onClick={() => confirm(`Remove ${f.name}?`) && run(() => api(`/projects/files/${f.id}`, { method: 'DELETE' }))}>Remove</button></li>)}</ul>
      <label className="block">Attach a file<input type="file" className="mt-1 block text-xs" onChange={(e) => { const input = e.currentTarget; const file = input.files?.[0]; if (!file) return; const fd = new FormData(); fd.set('file', file); run(() => upload(`/projects/tasks/${taskId}/files`, fd)); input.value = ''; }} /></label>
      {(err || files.error) && <p role="alert" className="text-red-600">{err || files.error}</p>}
    </div>
  );
}
