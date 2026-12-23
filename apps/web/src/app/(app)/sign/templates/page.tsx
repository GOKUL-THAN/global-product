'use client';
import { useState } from 'react';
import { api, upload } from '@/lib/api';
import { btn, DataTable, errMsg, inputCls, UploadModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function SignTemplates() {
  const me = useMe(); const canWrite = me.permissions.includes('sign.write');
  const [adding, setAdding] = useState(false); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList<any>(() => api('/sign/templates?pageSize=100'), []);
  const remove = async (id: string) => { setMsg(''); try { await api(`/sign/templates/${id}`, { method: 'DELETE' }); setMsg('Template deleted'); reload(); } catch (e) { setMsg(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Sign templates</h1>{canWrite && <button className={btn} onClick={() => setAdding(true)}>New template</button>}</div>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      <DataTable rows={data?.items ?? null} loading={!data} error={error} empty="No templates yet"
        columns={[{ header: 'Name', cell: (t: any) => t.name }, { header: 'Size', cell: (t: any) => `${(t.sizeBytes / 1024).toFixed(1)} KB` }, { header: '', cell: (t: any) => canWrite && <button className="text-red-600" onClick={() => confirm('Delete this template?') && remove(t.id)}>Delete</button> }]} />
      {adding && <UploadModal title="New template" onClose={() => setAdding(false)} onSubmit={async (fd) => { await upload('/sign/templates', fd); reload(); }}>
        <label className="block text-sm">Name *<input name="name" required maxLength={120} className={inputCls} /></label>
      </UploadModal>}
    </div>
  );
}
