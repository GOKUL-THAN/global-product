'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn, errMsg, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Organization() {
  const canEdit = useMe().permissions.includes('admin.organization.manage');
  const { data: org, error } = useList(() => api('/admin/organization'), []);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!org) return <p className="text-slate-500">Loading…</p>;
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setMsg(''); setErr('');
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    for (const k of Object.keys(f)) if (f[k] === '') delete f[k];
    const requireMfa = new FormData(e.currentTarget).get('requireMfa') === 'on';
    delete f.requireMfa;
    try { await api('/admin/organization', { method: 'PATCH', body: JSON.stringify({ ...f, requireMfa }) }); setMsg('Saved. Reload to refresh tax defaults across the app.'); } catch (x) { setErr(errMsg(x)); }
  }
  return (
    <form onSubmit={save} className="max-w-md space-y-3"><h1 className="text-2xl font-semibold">Organization</h1>
      <label className="block text-sm">Name<input name="name" defaultValue={org.name} disabled={!canEdit} className={inputCls} /></label>
      <label className="block text-sm">GSTIN<input name="gstin" defaultValue={org.gstin ?? ''} disabled={!canEdit} maxLength={15} className={inputCls} /></label>
      <label className="block text-sm">State code (derived from GSTIN if blank)<input name="stateCode" defaultValue={org.stateCode ?? ''} disabled={!canEdit} maxLength={2} className={inputCls} /></label>
      <p className="text-xs text-slate-500">Used by Books to choose CGST/SGST vs IGST.</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requireMfa" defaultChecked={org.requireMfa} disabled={!canEdit} /> Require two-factor authentication for everyone</label>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}{msg && <p role="status" className="text-sm text-green-700">{msg}</p>}
      {canEdit && <button className={btn}>Save</button>}
      {org.slug && <p className="text-sm text-slate-600">Public pages: <a className="text-indigo-600" href={`/help/${org.slug}`}>help centre</a> (published articles) · <a className="text-indigo-600" href={`/careers/${org.slug}`}>careers</a> (open jobs)</p>}</form>
  );
}
