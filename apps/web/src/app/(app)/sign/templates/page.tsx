'use client';
import { useState } from 'react';
import { api, post, upload } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, inputCls, UploadModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function SignTemplates() {
  const me = useMe(); const canWrite = me.permissions.includes('sign.write');
  const [adding, setAdding] = useState(false); const [msg, setMsg] = useState(''); const [bulk, setBulk] = useState<any>(null);
  const { data, error, reload } = useList<any>(() => api('/sign/templates?pageSize=100'), []);
  const remove = async (id: string) => { setMsg(''); try { await api(`/sign/templates/${id}`, { method: 'DELETE' }); setMsg('Template deleted'); reload(); } catch (e) { setMsg(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Sign templates</h1>{canWrite && <button className={btn} onClick={() => setAdding(true)}>New template</button>}</div>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      <DataTable rows={data?.items ?? null} loading={!data} error={error} empty="No templates yet"
        columns={[{ header: 'Name', cell: (t: any) => t.name }, { header: 'Size', cell: (t: any) => `${(t.sizeBytes / 1024).toFixed(1)} KB` }, { header: '', cell: (t: any) => canWrite && <span className="space-x-3"><button className="text-accent-text" onClick={() => setBulk(t)}>Send to many</button><button className="text-danger" onClick={() => confirm('Delete this template?') && remove(t.id)}>Delete</button></span> }]} />
      {bulk && <FormModal title={`Send ${bulk.name} to many`} submitLabel="Send" onClose={() => setBulk(null)} initial={{ title: bulk.name }}
        fields={[{ name: 'title', label: 'Title', required: true }, { name: 'recipients', label: 'Recipients, one per line: email, name', type: 'textarea', required: true }, { name: 'message', label: 'Message', type: 'textarea' }]}
        onSubmit={async (v) => {
          const recipients = v.recipients.split('\n').map((l: string) => l.split(',').map((p) => p.trim())).filter((p: string[]) => p[0]).map(([email, name]: string[]) => ({ email, name: name || undefined }));
          const r = await post(`/sign/templates/${bulk.id}/bulk-send`, { title: v.title, message: v.message, recipients });
          setMsg(`${r.sent.length} sent` + (r.failed.length ? `; not sent: ${r.failed.map((f: any) => `${f.email} (${f.reason})`).join(', ')}` : ''));
        }} />}
      {adding && <UploadModal title="New template" onClose={() => setAdding(false)} onSubmit={async (fd) => { await upload('/sign/templates', fd); reload(); }}>
        <label className="block text-sm">Name *<input name="name" required maxLength={120} className={inputCls} /></label>
      </UploadModal>}
    </div>
  );
}
