'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { btn, btn2, errMsg, inputCls, useList } from '@/components/ui';
import { applyBrand } from '@/lib/brand';
import { MenuSettings } from '@/components/menu-settings';

export default function Workspace() {
  const brand = useList<any>(() => api('/workspace/branding'), []);
  const branches = useList<any[]>(() => api('/workspace/branches'), []);
  const [picked, setPicked] = useState('');
  const detail = useList<any>(async () => (picked ? api(`/workspace/branches/${picked}`) : null), [picked]);
  const sso = useList<any>(() => api('/auth/sso/config'), []);
  const saveSso = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(async () => { await api('/auth/sso/config', { method: 'PUT', body: JSON.stringify({ issuer: f.get('issuer'), clientId: f.get('clientId'), clientSecret: f.get('clientSecret') || undefined, enabled: f.get('enabled') === 'on' }) }); sso.reload(); }, 'Single sign-on saved'); };
  const [colour, setColour] = useState(''); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  async function run(fn: () => Promise<unknown>, done = '') { setErr(''); setMsg(''); try { await fn(); setMsg(done); } catch (e) { setErr(errMsg(e)); } }
  const saveColour = (value: string | null) => run(async () => { await api('/workspace/branding', { method: 'PUT', body: JSON.stringify({ brandColor: value }) }); applyBrand(value); brand.reload(); }, 'Saved');
  const assign = (kind: string, id: string) => id && run(async () => { await api(`/workspace/branches/${picked}/${kind}/${id}`, { method: 'PUT' }); detail.reload(); });
  const d = picked && detail.data?.id === picked ? detail.data : null;
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Workspace</h1>
      {(err || brand.error || branches.error) && <p role="alert" className="text-red-600">{err || brand.error || branches.error}</p>}
      {msg && <p role="status" className="text-green-700">{msg}</p>}
      <section className="space-y-2 rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <h2 className="font-medium">Brand colour</h2>
        <p className="text-sm text-slate-500">Used for buttons and links for everyone in this organization.</p>
        <div className="flex items-center gap-2"><input type="color" aria-label="Brand colour" value={colour || brand.data?.brandColor || '#4f46e5'} onChange={(e) => setColour(e.target.value)} />
          <button className={btn} onClick={() => saveColour(colour || brand.data?.brandColor || '#4f46e5')}>Save colour</button>
          <button className={btn2} onClick={() => { setColour(''); saveColour(null); }}>Use default</button></div>
      </section>
      {brand.data && <MenuSettings appName={brand.data.appName} menu={brand.data.menu} />}
      <section className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <h2 className="font-medium">Branches</h2>
        <ul className="space-y-1 text-sm">{branches.data?.map((b) => <li key={b.id} className="flex items-center gap-2"><button className="text-indigo-600" onClick={() => setPicked(b.id)}>{b.code} · {b.name}</button>
          <button className="text-xs text-red-600" onClick={() => { if (confirm(`Delete branch ${b.name}?`)) run(async () => { await api(`/workspace/branches/${b.id}`, { method: 'DELETE' }); setPicked(''); branches.reload(); }); }}>Delete</button></li>)}
          {branches.data && !branches.data.length && <li className="text-slate-500">No branches yet</li>}</ul>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const v = Object.fromEntries(new FormData(form)) as Record<string, string>; run(async () => { await post('/workspace/branches', { code: v.code, name: v.name, address: v.address || undefined, stateCode: v.stateCode || undefined }); form.reset(); branches.reload(); }, 'Branch added'); }}>
          <label className="text-sm">Code<input name="code" required maxLength={20} className={inputCls} /></label>
          <label className="text-sm">Name<input name="name" required minLength={2} className={inputCls} /></label>
          <label className="text-sm">State code<input name="stateCode" maxLength={2} className={inputCls} /></label>
          <label className="text-sm">Address<input name="address" maxLength={300} className={inputCls} /></label>
          <button className={btn}>Add branch</button></form>
        {d && <div className="space-y-2 border-t pt-3 text-sm">
          <h3 className="font-medium">{d.name}</h3>
          <p>Employees: {d.employees.map((e: any) => e.fullName).join(', ') || 'none'}</p>
          <p>Warehouses: {d.warehouses.map((w: any) => w.name).join(', ') || 'none'}</p>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Add employee to branch" className={`${inputCls} !w-auto`} value="" onChange={(e) => assign('employee', e.target.value)}><option value="">Add employee…</option>{d.options.employees.map((e: any) => <option key={e.id} value={e.id}>{e.fullName}</option>)}</select>
            <select aria-label="Add warehouse to branch" className={`${inputCls} !w-auto`} value="" onChange={(e) => assign('warehouse', e.target.value)}><option value="">Add warehouse…</option>{d.options.warehouses.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
          </div></div>}
      </section>
      {sso.data && <section className="space-y-2 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200">
        <h2 className="text-base font-medium">Single sign-on (OpenID Connect)</h2>
        <p className="text-slate-500">Signs in people who already have an account only in this organization. Accounts with two-step codes keep using their password.</p>
        <p>Redirect URI to register with your provider: <code className="break-all">{sso.data.redirectUri}</code></p>
        <form onSubmit={saveSso} className="space-y-2">
          <label className="block">Issuer URL<input name="issuer" type="url" required defaultValue={sso.data.issuer} className={inputCls} /></label>
          <label className="block">Client ID<input name="clientId" required defaultValue={sso.data.clientId} className={inputCls} /></label>
          <label className="block">Client secret{sso.data.hasSecret && ' (leave blank to keep)'}<input name="clientSecret" type="password" autoComplete="off" className={inputCls} /></label>
          <label className="flex items-center gap-2"><input name="enabled" type="checkbox" defaultChecked={sso.data.enabled} />Turned on</label>
          <button className={btn}>Save single sign-on</button></form>
        {sso.data.enabled && <p>Sign-in link: <code className="break-all">{sso.data.signInUrl}</code></p>}
      </section>}
      <section className="space-y-2 rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <h2 className="font-medium">Export your data</h2>
        <p className="text-sm text-slate-500">All business records as one JSON file. Passwords, keys, uploaded files, mail and AI chats are not included.</p>
        <button className={btn2} onClick={() => run(() => downloadFile('/workspace/export', 'organization-export.json'))}>Download export</button>
      </section>
    </div>
  );
}
