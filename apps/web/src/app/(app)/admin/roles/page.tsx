'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, Modal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Roles() {
  const me = useMe(); const canManage = me.permissions.includes('admin.roles.manage');
  const { data, error, reload } = useList(() => api('/admin/roles'), []);
  const [creating, setCreating] = useState(false); const [view, setView] = useState<any>(null); const [msg, setMsg] = useState('');
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Roles & permissions</h1>{canManage && <button className={btn} onClick={() => setCreating(true)}>New custom role</button>}</div>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <DataTable rows={data ?? null} error={error}
        columns={[{ header: 'Role', cell: (r: any) => r.name }, { header: 'Type', cell: (r: any) => (r.isSystem ? 'System' : 'Custom') }, { header: 'Users', cell: (r: any) => r.users }, { header: 'Permissions', cell: (r: any) => r.permissions.length },
          { header: '', cell: (r: any) => <div className="flex gap-3 text-indigo-600"><button onClick={() => setView(r)}>View</button>
            {canManage && !r.isSystem && <button className="text-red-600" onClick={async () => { if (!confirm(`Delete role "${r.name}"?`)) return; try { await api(`/admin/roles/${r.id}`, { method: 'DELETE' }); reload(); } catch (e) { setMsg(errMsg(e)); } }}>Delete</button>}</div> }]} />
      {view && <Modal title={view.name} onClose={() => setView(null)}><ul className="max-h-72 overflow-auto text-sm">{view.permissions.map((p: string) => <li key={p} className="border-b py-1">{p}</li>)}</ul></Modal>}
      {creating && <CreateRole mine={me.permissions} onClose={() => setCreating(false)} onDone={reload} />}
    </div>
  );
}

function CreateRole({ mine, onClose, onDone }: { mine: string[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(''); const [sel, setSel] = useState<Set<string>>(new Set()); const [err, setErr] = useState('');
  const toggle = (p: string) => setSel((s) => { const n = new Set(s); n.has(p) ? n.delete(p) : n.add(p); return n; });
  const groups = mine.reduce<Record<string, string[]>>((a, p) => { (a[p.split('.')[0]] ??= []).push(p); return a; }, {});
  return (
    <Modal title="New custom role" onClose={onClose}>
      <input aria-label="Role name" placeholder="Role name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      <p className="mt-2 text-xs text-slate-500">You can only grant permissions you hold yourself.</p>
      <div className="mt-2 max-h-64 space-y-2 overflow-auto">{Object.entries(groups).map(([g, ps]) => <fieldset key={g} className="text-sm"><legend className="font-medium capitalize">{g}</legend>
        {ps.map((p) => <label key={p} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" checked={sel.has(p)} onChange={() => toggle(p)} />{p.split('.').slice(1).join('.')}</label>)}</fieldset>)}</div>
      {err && <p role="alert" className="mt-2 text-sm text-red-600">{err}</p>}
      <div className="mt-3 flex justify-end gap-2"><button className={btn2} onClick={onClose}>Cancel</button>
        <button className={btn} disabled={name.trim().length < 2 || !sel.size} onClick={async () => { try { await post('/admin/roles', { name: name.trim(), permissions: [...sel] }); onDone(); onClose(); } catch (e) { setErr(errMsg(e)); } }}>Create</button></div>
    </Modal>
  );
}
