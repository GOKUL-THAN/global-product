'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, Modal, useList, Badge, ErrorNote, card } from '@/components/ui';
import { useMe } from '@/lib/me';
import { formatDate } from '@/lib/format';

export default function Users() {
  const me = useMe(); const canManage = me.permissions.includes('admin.users.manage');
  const [q, setQ] = useState(''); const [page, setPage] = useState(1);
  const { data, error, reload } = useList(() => api(`/admin/users?page=${page}&pageSize=15&q=${encodeURIComponent(q)}`), [q, page]);
  const roles = useList(() => api('/admin/roles'), []);
  const inv = useList(() => api('/admin/invitations'), []);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [managing, setManaging] = useState<any>(null);
  async function invite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setMsg(''); setErr(''); const form = e.currentTarget; const f = new FormData(form);
    try { await post('/admin/invitations', { email: f.get('email'), roleId: f.get('roleId'), products: me.products.map((p) => p.key) }); setMsg('Invitation created. The invitee receives a link by email (mail transport permitting).'); form.reset(); inv.reload(); }
    catch (x) { setErr(errMsg(x)); }
  }
  async function toggle(u: any) {
    setErr('');
    try { await api(`/admin/users/${u.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' }) }); reload(); }
    catch (x) { setErr(errMsg(x)); }
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Users & access</h1>
      <ErrorNote>{err}</ErrorNote>{msg && <p role="status" className="text-sm text-success">{msg}</p>}
      {canManage && <form onSubmit={invite} className={`${card} flex flex-wrap gap-2 p-4`}>
        <input name="email" type="email" required aria-label="Invite email" placeholder="email@company.com" className={`${inputCls} sm:!w-64`} />
        <select name="roleId" required aria-label="Invite role" className={`${inputCls} sm:!w-auto`}>{(roles.data ?? []).map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <button className={btn}>Invite</button></form>}
      <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search users" aria-label="Search users" className={inputCls + ' max-w-xs'} />
      <DataTable rows={data?.items ?? null} error={error} total={data?.total} page={page} pageSize={15} onPage={setPage}
        columns={[{ header: 'Name', cell: (u: any) => u.fullName }, { header: 'Email', cell: (u: any) => u.email }, { header: 'Roles', cell: (u: any) => u.roles.map((r: any) => r.name).join(', ') },
          { header: 'Products', cell: (u: any) => u.products.length }, { header: 'MFA', cell: (u: any) => (u.mfaEnabled ? 'On' : 'Off') }, { header: 'Status', cell: (u: any) => <Badge tone={u.status === 'ACTIVE' ? 'success' : u.status === 'SUSPENDED' ? 'danger' : 'neutral'}>{u.status}</Badge> },
          { header: '', cell: (u: any) => canManage && <div className="flex gap-3 text-accent-text"><button onClick={() => setManaging(u)}>Manage access</button><button onClick={() => toggle(u)}>{u.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}</button></div> }]} />
      {(inv.data?.length ?? 0) > 0 && <section><h2 className="mb-2 font-medium">Pending invitations</h2>
        <ul className={`${card} text-sm`}>{inv.data.map((i: any) => <li key={i.id} className="flex flex-wrap justify-between gap-2 border-b p-3 last:border-0"><span>{i.email} · {i.role.name}</span><span className="text-faint">expires {formatDate(i.expiresAt)}</span></li>)}</ul></section>}
      {managing && <Manage user={managing} roles={roles.data ?? []} onClose={() => setManaging(null)} onDone={reload} />}
    </div>
  );
}

function Manage({ user, roles, onClose, onDone }: { user: any; roles: any[]; onClose: () => void; onDone: () => void }) {
  const prods = useList(() => api('/admin/products'), []);
  const [roleIds, setRoleIds] = useState<Set<string>>(new Set(user.roles.map((r: any) => r.id)));
  const [products, setProducts] = useState<Set<string>>(new Set(user.products));
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const flip = (set: Set<string>, v: string, fn: (s: Set<string>) => void) => { const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); fn(n); };
  async function save() {
    setErr(''); setBusy(true);
    try {
      await api(`/admin/users/${user.id}/roles`, { method: 'PUT', body: JSON.stringify({ roleIds: [...roleIds] }) });
      await api(`/admin/users/${user.id}/products`, { method: 'PUT', body: JSON.stringify({ products: [...products] }) });
      onDone(); onClose();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Access for ${user.fullName}`} onClose={onClose}>
      <fieldset className="mb-3"><legend className="mb-1 text-sm font-medium">Roles</legend>
        {roles.map((r) => <label key={r.id} className="mr-3 inline-flex items-center gap-1 text-sm"><input type="checkbox" checked={roleIds.has(r.id)} onChange={() => flip(roleIds, r.id, setRoleIds)} />{r.name}</label>)}</fieldset>
      <fieldset><legend className="mb-1 text-sm font-medium">Products</legend>
        {(prods.data ?? []).filter((p: any) => p.status === 'ACTIVE').map((p: any) => <label key={p.key} className="mr-3 inline-flex items-center gap-1 text-sm"><input type="checkbox" checked={products.has(p.key)} onChange={() => flip(products, p.key, setProducts)} />{p.name}</label>)}</fieldset>
      {err && <div className="mt-2"><ErrorNote>{err}</ErrorNote></div>}
      <div className="mt-4 flex justify-end gap-2"><button className={btn2} onClick={onClose}>Cancel</button><button className={btn} disabled={busy || !roleIds.size} onClick={save}>Save</button></div>
    </Modal>
  );
}
