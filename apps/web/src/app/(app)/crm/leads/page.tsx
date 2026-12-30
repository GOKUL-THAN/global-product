'use client';
import { splitCustom, useCustomFields } from '@/lib/crm-meta';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, FormModal, inputCls, Modal, useList, Badge, ErrorNote } from '@/components/ui';
import { downloadCsv } from '@/lib/download';
import { useMe } from '@/lib/me';
import { Duplicates } from '@/components/duplicates';

const STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'CONVERTED'];
const TONE: Record<string, 'accent' | 'success' | 'warn'> = { NEW: 'accent', CONTACTED: 'warn', QUALIFIED: 'success', CONVERTED: 'success' };
export default function Leads() {
  const me = useMe(); const canWrite = me.permissions.includes('crm.write');
  const cf = useCustomFields('lead'); const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false); const [importing, setImporting] = useState(false); const [msg, setMsg] = useState('');
  const { data, error, reload } = useList(() => api(`/crm/leads?page=${page}&pageSize=15&q=${encodeURIComponent(q)}&status=${status}`), [q, status, page]);
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); reload(); } catch (e) { setMsg(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Leads</h1>
        <div className="flex flex-wrap gap-2"><Duplicates entity="leads" /><button className={btn2} onClick={() => downloadCsv('/crm/leads/export', 'leads.csv').catch((e) => setMsg(errMsg(e)))}>Export CSV</button>
          {canWrite && <><button className={btn2} onClick={() => setImporting(true)}>Import CSV</button><button className={btn} onClick={() => setCreating(true)}>New lead</button></>}</div></div>
      <div className="flex flex-wrap gap-2"><input aria-label="Search leads" placeholder="Search name, company, email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className={inputCls + ' max-w-xs'} />
        <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={inputCls + ' max-w-[10rem]'}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
      {msg && <p role="status" className="text-sm text-fg">{msg}</p>}
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage} empty="No leads match"
        columns={[{ header: 'Name', cell: (r: any) => <Link className="text-accent-text" href={`/crm/leads/${r.id}`}>{r.firstName} {r.lastName}</Link> }, { header: 'Company', cell: (r: any) => r.company ?? '—' }, { header: 'Email', cell: (r: any) => r.email ?? '—' },
          { header: 'Source', cell: (r: any) => r.source ?? '—' }, { header: 'Score', cell: (r: any) => r.score }, { header: 'Status', cell: (r: any) => <Badge tone={TONE[r.status]}>{r.status}</Badge> },
          { header: '', cell: (r: any) => canWrite && <div className="flex gap-3 text-accent-text">
            {r.status !== 'CONVERTED' && <button onClick={() => act(() => post(`/crm/leads/${r.id}/convert`, {}), 'Lead converted to contact, account and deal')}>Convert</button>}
            <button className="text-danger" onClick={() => confirm('Delete this lead?') && act(() => api(`/crm/leads/${r.id}`, { method: 'DELETE' }), 'Lead deleted')}>Delete</button></div> }]} />
      {creating && <FormModal title="New lead" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/crm/leads', splitCustom(v, cf.defs)); reload(); }}
        fields={[{ name: 'firstName', label: 'First name', required: true }, { name: 'lastName', label: 'Last name', required: true }, { name: 'company', label: 'Company' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' }, { name: 'source', label: 'Source (website, referral, event…)' }, { name: 'stateCode', label: 'State code (used for territory assignment)' }, ...cf.fields]} />}
      {importing && <ImportModal onClose={() => { setImporting(false); reload(); }} />}
    </div>
  );
}

function ImportModal({ onClose }: { onClose: () => void }) {
  const [csv, setCsv] = useState(''); const [res, setRes] = useState<any>(null); const [err, setErr] = useState('');
  return (
    <Modal title="Import leads from CSV" onClose={onClose}>
      <p className="mb-2 text-xs text-faint">Columns: firstName, lastName (required), company, email, phone, source</p>
      <input type="file" accept=".csv,text/csv" aria-label="CSV file" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} className="mb-2 text-sm" />
      <textarea aria-label="CSV text" value={csv} onChange={(e) => setCsv(e.target.value)} rows={6} className={inputCls} />
      <ErrorNote>{err}</ErrorNote>
      {res && <p role="status" className="text-sm">Imported {res.imported}, rejected {res.rejected}{res.errors.map((e: any) => ` · row ${e.row}: ${e.error}`)}</p>}
      <div className="mt-3 flex justify-end gap-2"><button className={btn2} onClick={onClose}>Close</button>
        <button className={btn} disabled={!csv} onClick={async () => { setErr(''); try { setRes(await post('/crm/leads/import', { csv })); } catch (e) { setErr(errMsg(e)); } }}>Import</button></div>
    </Modal>
  );
}
