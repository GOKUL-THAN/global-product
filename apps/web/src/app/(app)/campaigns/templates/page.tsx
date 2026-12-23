'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Templates() {
  const me = useMe(); const canWrite = me.permissions.includes('campaigns.write');
  const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [creating, setCreating] = useState(false); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api(`/campaigns/templates?page=${page}&pageSize=15&q=${encodeURIComponent(q)}`), [q, page]);
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); reload(); } catch (e) { setMsg(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Email templates</h1>
        {canWrite && <button className={btn} onClick={() => setCreating(true)}>New template</button>}</div>
      <div className="flex gap-2"><input aria-label="Search templates" placeholder="Search name, subject" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} /></div>
      {msg && <p role="status" className="text-sm text-slate-700">{msg}</p>}
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage} empty="No templates yet"
        columns={[
          { header: 'Name', cell: (r: any) => <span className="font-medium">{r.name}</span> },
          { header: 'Subject', cell: (r: any) => r.subject },
          { header: 'Default', cell: (r: any) => r.isDefault ? <span className="text-xs bg-green-100 text-green-700 rounded px-2 py-0.5">Yes</span> : <span className="text-xs text-slate-400">No</span> },
        ]} />
      {creating && <FormModal title="New email template" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/campaigns/templates', v); reload(); }}
        fields={[
          { name: 'name', label: 'Template name', required: true },
          { name: 'subject', label: 'Subject', required: true },
          { name: 'htmlBody', label: 'HTML body', type: 'textarea', required: true },
          { name: 'textBody', label: 'Plain-text body', type: 'textarea' },
        ]} />}
    </div>
  );
}
