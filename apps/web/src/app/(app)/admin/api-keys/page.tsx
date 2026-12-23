'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, Modal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function ApiKeys() {
  const me = useMe();
  const { data, error, reload } = useList(() => api('/admin/api-keys'), []);
  const [creating, setCreating] = useState(false); const [shown, setShown] = useState(''); const [msg, setMsg] = useState('');
  const [name, setName] = useState(''); const [days, setDays] = useState('90'); const [scopes, setScopes] = useState<string[]>([]); const [formErr, setFormErr] = useState('');
  const grantable = me.permissions.filter((p) => !p.startsWith('admin.') && !p.startsWith('ai.') && me.products.some((x) => p.startsWith(`${x.key}.`))).sort();
  async function create(e: React.FormEvent) {
    e.preventDefault(); setFormErr('');
    try { const r = await post('/admin/api-keys', { name, scopes, expiresInDays: days ? Number(days) : undefined }); setShown(r.key); setCreating(false); setName(''); setScopes([]); reload(); } catch (x) { setFormErr(errMsg(x)); }
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">API keys</h1><button className={btn} onClick={() => setCreating(true)}>Create key</button></div>
      <p className="text-sm text-slate-600">Send a key as <code>Authorization: Bearer gmk_…</code>. It acts as you, limited to the scopes you pick, on product endpoints only.</p>
      {shown && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">Copy your new key now — it will not be shown again:<br /><code className="select-all break-all font-mono">{shown}</code></div>}
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <DataTable rows={data ?? null} error={error} empty="No API keys"
        columns={[{ header: 'Name', cell: (k: any) => k.name }, { header: 'Prefix', cell: (k: any) => `${k.prefix}…` }, { header: 'Scopes', cell: (k: any) => k.scopes.join(', ') || 'none' },
          { header: 'Expires', cell: (k: any) => (k.expiresAt ? new Date(k.expiresAt).toLocaleDateString() : 'never') }, { header: 'Last used', cell: (k: any) => (k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : '—') },
          { header: '', cell: (k: any) => <button className="text-red-600" onClick={async () => { if (!confirm(`Revoke key "${k.name}"?`)) return; try { await api(`/admin/api-keys/${k.id}`, { method: 'DELETE' }); reload(); } catch (e) { setMsg(errMsg(e)); } }}>Revoke</button> }]} />
      {creating && <Modal title="Create API key" onClose={() => setCreating(false)}>
        <form onSubmit={create} className="space-y-3 text-sm">
          <label className="block">Key name *<input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></label>
          <label className="block">Expires after (days, blank = never)<input type="number" min={1} max={730} value={days} onChange={(e) => setDays(e.target.value)} className={inputCls} /></label>
          <fieldset className="max-h-48 space-y-1 overflow-y-auto"><legend className="font-medium">Scopes</legend>{grantable.map((p) => <label key={p} className="flex items-center gap-2"><input type="checkbox" checked={scopes.includes(p)} onChange={(e) => setScopes(e.target.checked ? [...scopes, p] : scopes.filter((x) => x !== p))} />{p}</label>)}</fieldset>
          {formErr && <p role="alert" className="text-red-600">{formErr}</p>}
          <div className="flex justify-end gap-2"><button type="button" className={btn2} onClick={() => setCreating(false)}>Cancel</button><button className={btn}>Save</button></div>
        </form></Modal>}
    </div>
  );
}
