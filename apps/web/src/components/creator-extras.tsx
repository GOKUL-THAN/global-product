'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, FormModal, Modal, useList } from '@/components/ui';

/** Public form link and validation rules for one table. */
export function CreatorExtras({ table, reload }: { table: any; reload: () => void }) {
  const [err, setErr] = useState(''); const [editing, setEditing] = useState(false);
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(errMsg(e)); } };
  const text = (table.rules ?? []).map((r: any) => `${r.left} | ${r.op} | ${r.right} | ${r.message}`).join('\n');
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button className={btn2} onClick={() => run(() => post(`/creator/tables/${table.id}/public-link`, { enabled: !table.publicToken }))}>{table.publicToken ? 'Turn off public form' : 'Make a public form'}</button>
      {table.publicToken && <a className="break-all text-indigo-600" href={`/c/${table.publicToken}`} target="_blank">/c/{table.publicToken}</a>}
      <button className={btn2} onClick={() => setEditing(true)}>Validation rules</button>
      {err && <p role="alert" className="text-red-600">{err}</p>}
      {editing && <FormModal title="Validation rules" onClose={() => setEditing(false)} initial={{ rules: text }}
        fields={[{ name: 'rules', label: 'One per line: left | < <= > >= = != | right | message. Use number field keys, e.g. price | >= | cost | Price is below cost', type: 'textarea' }]}
        onSubmit={async (v) => { await post(`/creator/tables/${table.id}/rules`, { rules: (v.rules ?? '').split('\n').filter((l) => l.trim()).map((l) => { const [left, op, right, ...message] = l.split('|').map((s) => s.trim()); return { left, op, right, message: message.join('|') }; }) }); reload(); }} />}
    </div>
  );
}

/** Simple pages made of text, record lists and grouped counts. */
export function AppPages({ appId, tables, manage }: { appId: string; tables: any[]; manage: boolean }) {
  const pages = useList<any>(() => api(`/creator/apps/${appId}/pages`), [appId]);
  const [shown, setShown] = useState<any>(null); const [adding, setAdding] = useState(false); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); } catch (e) { setErr(errMsg(e)); } };
  const options = tables.map((t) => ({ value: t.id, label: t.name }));
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between"><h2 className="font-medium">Pages</h2>{manage && <button className={btn2} onClick={() => setAdding(true)}>New page</button>}</div>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <div className="flex flex-wrap gap-2">{(pages.data ?? []).map((p: any) => <span key={p.id} className="flex items-center gap-1"><button className={btn} onClick={() => run(async () => setShown(await api(`/creator/pages/${p.id}`)))}>{p.name}</button>
        {manage && <button aria-label={`Delete page ${p.name}`} className="text-red-600" onClick={() => confirm('Delete this page?') && run(async () => { await api(`/creator/pages/${p.id}`, { method: 'DELETE' }); pages.reload(); })}>✕</button>}</span>)}</div>
      {shown && <Modal title={shown.name} onClose={() => setShown(null)}><div className="max-h-[60vh] space-y-4 overflow-y-auto text-sm">{shown.blocks.map((b: any, i: number) => <div key={i}>
        {b.error && <p className="text-red-600">{b.error}</p>}
        {b.type === 'text' && <p className="whitespace-pre-wrap">{b.text}</p>}
        {b.type === 'report' && b.data && <ul><li className="font-medium">By {b.data.groupBy}</li>{b.data.rows.map((r: any) => <li key={r.label}>{r.label}: {r.count}{b.data.sum ? ` · ${r.total}` : ''}</li>)}</ul>}
        {b.type === 'list' && b.data && <table className="w-full"><thead><tr>{b.data.table.fields.map((f: any) => <th key={f.key} className="text-left">{f.label}</th>)}</tr></thead><tbody>{b.data.items.map((r: any) => <tr key={r.id} className="border-t">{b.data.table.fields.map((f: any) => <td key={f.key}>{f.type === 'file' ? (r.data[f.key] ? 'file' : '') : String(r.data[f.key] ?? '')}</td>)}</tr>)}</tbody></table>}
      </div>)}</div></Modal>}
      {adding && <FormModal title="New page" onClose={() => setAdding(false)} fields={[{ name: 'name', label: 'Page name', required: true }, { name: 'text', label: 'Introduction text', type: 'textarea' }, { name: 'list', label: 'Show latest records of', type: 'select', options }, { name: 'report', label: 'Count records of', type: 'select', options }, { name: 'groupBy', label: 'Grouped by field key (needed for the count)' }]}
        onSubmit={async (v) => { const blocks = [v.text && { type: 'text', text: v.text }, v.list && { type: 'list', tableId: v.list }, v.report && { type: 'report', tableId: v.report, groupBy: v.groupBy }].filter(Boolean); await post(`/creator/apps/${appId}/pages`, { name: v.name, blocks }); pages.reload(); }} />}
    </section>
  );
}
