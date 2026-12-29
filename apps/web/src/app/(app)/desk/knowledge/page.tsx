'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, card, ErrorNote, errMsg, FormModal, inputCls, Modal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Knowledge() {
  const me = useMe(); const canWrite = me.permissions.includes('desk.write'); const isAdmin = me.permissions.includes('desk.admin');
  const [q, setQ] = useState(''); const [creating, setCreating] = useState(false); const [open, setOpen] = useState<any>(null); const [err, setErr] = useState('');
  const { data, error, reload } = useList(() => api(`/desk/articles?pageSize=50&q=${encodeURIComponent(q)}`), [q]);
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Knowledge base</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New article</button>}</div>
      <input aria-label="Search" placeholder="Search articles" value={q} onChange={(e) => setQ(e.target.value)} className={inputCls + ' max-w-sm'} />
      <ErrorNote>{error || err}</ErrorNote>
      <ul className="space-y-2">{(data?.items ?? []).map((a: any) => <li key={a.id} className={`${card} flex flex-wrap items-center justify-between gap-2 p-3`}><button className="text-start font-medium text-accent-text" onClick={() => setOpen(a)}>{a.title}</button>
        <span className="space-x-3 text-sm"><span className="text-faint">{a.status}{a.category ? ` · ${a.category}` : ''}</span>{canWrite && <button className="text-accent-text" onClick={() => run(() => api(`/desk/articles/${a.id}`, { method: 'PATCH', body: JSON.stringify({ status: a.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED' }) }))}>{a.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}</button>}{isAdmin && <button className="text-danger" onClick={() => run(() => api(`/desk/articles/${a.id}`, { method: 'DELETE' }))}>Delete</button>}</span></li>)}
        {data && !data.items.length && <li className="text-sm text-faint">No articles yet.</li>}</ul>
      {creating && <FormModal title="New article" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/desk/articles', v); reload(); }} initial={{ status: 'DRAFT' }} fields={[{ name: 'title', label: 'Title', required: true }, { name: 'category', label: 'Category' }, { name: 'status', label: 'Status', type: 'select', options: [{ value: 'DRAFT', label: 'Draft' }, { value: 'PUBLISHED', label: 'Published' }] }, { name: 'body', label: 'Content', type: 'textarea', required: true }]} />}
      {open && <Modal title={open.title} onClose={() => setOpen(null)}><p className="whitespace-pre-wrap text-sm">{open.body}</p></Modal>}
    </div>
  );
}
