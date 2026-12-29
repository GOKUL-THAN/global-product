'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, post, upload } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, useList } from '@/components/ui';
import { downloadCsv } from '@/lib/download';
import { TableReport } from '@/components/table-report';
import { RecordForm, SharingForm, TableForm } from '@/components/creator-forms';
import { useMe } from '@/lib/me';
import { AppPages, CreatorExtras } from '@/components/creator-extras';

const send = (url: string, method: string, body?: unknown) => api(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export default function AppPage() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const me = useMe();
  const app = useList<any>(() => api(`/creator/apps/${id}`), [id]);
  const [tableId, setTableId] = useState(''); const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [err, setErr] = useState('');
  const current = app.data?.tables.find((t: any) => t.id === tableId) ?? app.data?.tables[0];
  const recs = useList<any>(() => (current ? api(`/creator/tables/${current.id}/records?page=${page}&q=${encodeURIComponent(q)}`) : Promise.resolve(null)), [current?.id, page, q, app.data]);
  const [modal, setModal] = useState<{ kind: 'table' | 'record' | 'share'; edit?: any } | null>(null);
  if (!app.data) return <p role={app.error ? 'alert' : undefined} className={app.error ? 'text-red-600' : 'text-slate-500'}>{app.error || 'Loading…'}</p>;
  const manage = app.data.level === 'MANAGE' && me.permissions.includes('creator.write');
  const edit = app.data.level !== 'VIEW';
  const data = recs.data?.table.id === current?.id ? recs.data : null;
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); app.reload(); } catch (e) { setErr(errMsg(e)); } };
  const show = (f: any, v: any) => (v === null || v === undefined ? '' : f.type === 'file' ? <button className="text-indigo-600" onClick={() => downloadCsv(`/creator/files/${v}`, f.label).catch((e) => setErr(errMsg(e)))}>Download</button> : f.type === 'checkbox' ? (v ? 'Yes' : 'No') : f.type === 'link' ? data.links[f.key]?.find((x: any) => x.id === v)?.title ?? '' : String(v));
  return (
    <div className="space-y-4">
      <Link href="/creator" className="text-sm text-indigo-600">← Apps</Link>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">{app.data.name}</h1>
        {manage && <div className="flex gap-2"><button className={btn2} onClick={() => setModal({ kind: 'share' })}>Share</button><button className={btn2} onClick={() => setModal({ kind: 'table' })}>New table</button>
          <button className="text-sm text-red-600" onClick={() => confirm(`Delete "${app.data.name}" with all its tables and records? This cannot be undone.`) && run(async () => { await send(`/creator/apps/${id}`, 'DELETE'); router.push('/creator'); })}>Delete app</button></div>}</div>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      {!app.data.tables.length && <p className="text-sm text-slate-500">No tables yet.</p>}
      <div className="flex flex-wrap gap-2">{app.data.tables.map((t: any) => <button key={t.id} className={t.id === current?.id ? btn : btn2} onClick={() => { setTableId(t.id); setPage(1); setQ(''); }}>{t.name}</button>)}</div>
      {current && <>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Search records" placeholder="Search" className={inputCls + ' max-w-xs'} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          {edit && <button className={btn} disabled={!data} onClick={() => setModal({ kind: 'record' })}>New record</button>}
          <button className={btn2} onClick={() => downloadCsv(`/creator/tables/${current.id}/export`, `${current.name}.csv`).catch((e) => setErr(errMsg(e)))}>Export CSV</button>
          {edit && <label className={btn2 + ' cursor-pointer'}>Import CSV<input type="file" accept=".csv" className="sr-only" onChange={(e) => { const input = e.currentTarget; const file = input.files?.[0]; if (!file) return; const fd = new FormData(); fd.set('file', file); run(() => upload(`/creator/tables/${current.id}/import`, fd)); input.value = ''; }} /></label>}
          {manage && <><button className={btn2} onClick={() => setModal({ kind: 'table', edit: current })}>Edit table</button>
            <button className="text-sm text-red-600" onClick={() => confirm(`Delete table "${current.name}" and its records? This cannot be undone.`) && run(() => send(`/creator/tables/${current.id}`, 'DELETE'))}>Delete table</button></>}
        </div>
        {manage && <CreatorExtras table={current} reload={app.reload} />}
        <TableReport table={current} />
        <DataTable rows={data?.items ?? null} error={recs.error} loading total={data?.total} page={page} pageSize={data?.pageSize} onPage={setPage} columns={[
          ...current.fields.map((f: any) => ({ header: f.label, cell: (r: any) => (data ? show(f, r.data[f.key]) : '') })),
          ...(edit ? [{ header: '', cell: (r: any) => <div className="flex gap-2"><button className="text-indigo-600" onClick={() => setModal({ kind: 'record', edit: r })}>Edit</button>
            <button className="text-red-600" onClick={() => confirm('Delete this record?') && run(() => send(`/creator/records/${r.id}`, 'DELETE'))}>Delete</button></div> }] : []),
        ]} />
      </>}
      <AppPages appId={id} tables={app.data.tables} manage={manage} />
      {modal?.kind === 'share' && <SharingForm app={app.data} onClose={() => setModal(null)} onSave={async (b) => { await send(`/creator/apps/${id}/sharing`, 'PUT', b); app.reload(); }} />}
      {modal?.kind === 'table' && <TableForm table={modal.edit} tables={app.data.tables} onClose={() => setModal(null)} onSave={async (b) => { if (modal.edit) await send(`/creator/tables/${modal.edit.id}`, 'PATCH', b); else { const t: any = await post(`/creator/apps/${id}/tables`, b); setTableId(t.id); } app.reload(); }} />}
      {modal?.kind === 'record' && data && <RecordForm tableId={current.id} fields={current.fields} links={data.links} record={modal.edit} onClose={() => setModal(null)}
        onSave={async (d) => { if (modal.edit) await send(`/creator/records/${modal.edit.id}`, 'PATCH', { data: d, version: modal.edit.version }); else await post(`/creator/tables/${current.id}/records`, { data: d }); app.reload(); }} />}
    </div>
  );
}
