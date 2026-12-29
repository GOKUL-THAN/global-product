'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, Modal, useList, Badge, ErrorNote } from '@/components/ui';
import { formatDateTime } from '@/lib/format';

export default function Webhooks() {
  const { data, error, reload } = useList<any>(() => api('/admin/webhooks'), []);
  const [creating, setCreating] = useState(false); const [secret, setSecret] = useState(''); const [msg, setMsg] = useState(''); const [open, setOpen] = useState<any>(null);
  const [url, setUrl] = useState(''); const [events, setEvents] = useState<string[]>([]); const [formErr, setFormErr] = useState('');
  const run = async (fn: () => Promise<unknown>, ok = '') => { setMsg(''); try { await fn(); setMsg(ok); reload(); } catch (e) { setMsg(errMsg(e)); } };
  async function create(e: React.FormEvent) {
    e.preventDefault(); setFormErr('');
    try { const r = await post('/admin/webhooks', { url, events }); setSecret(r.secret); setCreating(false); setUrl(''); setEvents([]); reload(); } catch (x) { setFormErr(errMsg(x)); }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Webhooks</h1><button className={btn} onClick={() => setCreating(true)}>Add webhook</button></div>
      <p className="text-sm text-muted">We send a signed POST to your https address when something happens. Verify the <code>x-gm-signature</code> header: HMAC-SHA256 of <code>timestamp.body</code> with your signing secret.</p>
      {secret && <div role="status" className="rounded-lg border border-warn bg-warn-soft p-3 text-sm">Copy the signing secret now — it will not be shown again:<br /><code className="select-all break-all font-mono">{secret}</code></div>}
      {msg && <p role="status" className="text-sm text-fg">{msg}</p>}
      <DataTable rows={data?.items ?? null} error={error} empty="No webhooks"
        columns={[{ header: 'URL', cell: (w: any) => <span className="break-all">{w.url}</span> }, { header: 'Events', cell: (w: any) => w.events.join(', ') }, { header: 'State', cell: (w: any) => <Badge tone={w.active ? 'success' : 'neutral'}>{w.active ? 'On' : 'Off'}</Badge> },
          { header: '', cell: (w: any) => <span className="space-x-3 whitespace-nowrap">
            <button className="text-accent-text" onClick={() => setOpen(w)}>Deliveries</button>
            <button className="text-accent-text" onClick={() => run(() => post(`/admin/webhooks/${w.id}/ping`), 'Test queued')}>Test</button>
            <button className="text-accent-text" onClick={() => run(() => api(`/admin/webhooks/${w.id}`, { method: 'PATCH', body: JSON.stringify({ active: !w.active }) }))}>{w.active ? 'Turn off' : 'Turn on'}</button>
            <button className="text-danger" onClick={() => confirm('Delete this webhook?') && run(() => api(`/admin/webhooks/${w.id}`, { method: 'DELETE' }))}>Delete</button></span> }]} />
      {creating && <Modal title="Add webhook" onClose={() => setCreating(false)}>
        <form onSubmit={create} className="space-y-3 text-sm">
          <label className="block">URL *<input required type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/hooks" className={inputCls} /></label>
          <fieldset className="space-y-1"><legend className="font-medium">Events *</legend>{(data?.events ?? []).map((ev: string) => <label key={ev} className="flex items-center gap-2"><input type="checkbox" checked={events.includes(ev)} onChange={(e) => setEvents(e.target.checked ? [...events, ev] : events.filter((x) => x !== ev))} />{ev}</label>)}</fieldset>
          <ErrorNote>{formErr}</ErrorNote>
          <div className="flex justify-end gap-2"><button type="button" className={btn2} onClick={() => setCreating(false)}>Cancel</button><button className={btn} disabled={!events.length}>Save</button></div>
        </form></Modal>}
      {open && <Deliveries hook={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Deliveries({ hook, onClose }: { hook: any; onClose: () => void }) {
  const { data, error, reload } = useList<any>(() => api(`/admin/webhooks/${hook.id}/deliveries`), [hook.id]);
  return (
    <Modal title="Recent deliveries" onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      <ul className="max-h-96 space-y-2 overflow-y-auto text-sm">{data?.items.map((d: any) => <li key={d.id} className="rounded p-2 ring-1 ring-line">
        <div className="flex flex-wrap justify-between gap-2"><span className="break-all">{d.type}</span><span><Badge tone={d.status === 'FAILED' ? 'danger' : 'neutral'}>{d.status}</Badge>{d.responseCode ? ` · ${d.responseCode}` : ''}</span></div>
        <div className="text-xs text-faint">{formatDateTime(d.createdAt)} · {d.attempts} attempt(s){d.lastError ? ` · ${d.lastError}` : ''}</div>
        {d.status === 'FAILED' && <button className="text-accent-text" onClick={async () => { await post(`/admin/webhooks/deliveries/${d.id}/redeliver`); reload(); }}>Send again</button>}</li>)}
        {data && !data.items.length && <li className="text-faint">Nothing sent yet.</li>}</ul>
    </Modal>
  );
}
