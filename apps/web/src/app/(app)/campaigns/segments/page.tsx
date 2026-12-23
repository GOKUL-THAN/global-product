'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Segments() {
  const me = useMe(); const canWrite = me.permissions.includes('campaigns.write');
  const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [creating, setCreating] = useState(false); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api(`/campaigns/segments?page=${page}&pageSize=15&q=${encodeURIComponent(q)}`), [q, page]);
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); reload(); } catch (e) { setMsg(errMsg(e)); } };
  const onDelete = (id: string) => act(() => api(`/campaigns/segments/${id}`, { method: 'DELETE' }), 'Segment deleted');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Contact segments</h1>
        {canWrite && <button className={btn} onClick={() => setCreating(true)}>New segment</button>}</div>
      <div className="flex gap-2"><input aria-label="Search segments" placeholder="Search name" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} /></div>
      {msg && <p role="status" className="text-sm text-slate-700">{msg}</p>}
      <p className="text-xs text-slate-500">Conditions are a JSON array of filters over CRM contacts, e.g. field equals value. Supported fields: firstName, lastName, email, phone, city, state, source.</p>
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage} empty="No segments yet"
        columns={[
          { header: 'Name', cell: (r: any) => <span className="font-medium">{r.name}</span> },
          { header: 'Members', cell: (r: any) => r.memberCount },
          { header: '', cell: (r: any) => canWrite ? (<button className="text-red-600" onClick={() => onDelete(r.id)}>Delete</button>) : null },
        ]} />
      {creating && <FormModal title="New segment" onClose={() => setCreating(false)} onSubmit={async (v) => {
        try { v.conditions = JSON.parse(v.conditions || '[]'); } catch { setMsg('Conditions must be valid JSON'); return; }
        await post('/campaigns/segments', v); reload(); setCreating(false);
      }}
        fields={[
          { name: 'name', label: 'Segment name', required: true },
          { name: 'description', label: 'Description', type: 'textarea' },
          { name: 'conditions', label: 'Conditions (JSON array)', type: 'textarea', required: true },
        ]} />}
    </div>
  );
}
