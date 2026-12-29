'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn, btn2, errMsg, inputCls } from '@/components/ui';
import { FIXED, type MenuConfig, navGroups, orderGroups } from '@/lib/nav';
import { useMe } from '@/lib/me';

/** The organization's app name and menu. Sections you cannot see yourself are left as they were. */
export function MenuSettings({ appName, menu }: { appName: string | null; menu: MenuConfig | null }) {
  const me = useMe();
  const [name, setName] = useState(appName ?? '');
  const [hidden, setHidden] = useState<string[]>(menu?.hidden ?? []);
  const [labels, setLabels] = useState<Record<string, string>>(menu?.labels ?? {});
  const [order, setOrder] = useState<string[]>(menu?.order ?? []);
  const [err, setErr] = useState('');
  const groups = orderGroups(navGroups(me), order).filter((g) => g.key !== 'home');
  const move = (i: number, by: number) => { const keys = groups.map((g) => g.key); [keys[i], keys[i + by]] = [keys[i + by], keys[i]]; setOrder(keys); };
  const label = (key: string, fallback: string) => <input aria-label={`Name for ${fallback}`} maxLength={40} placeholder={fallback} value={labels[key] ?? ''} onChange={(e) => setLabels({ ...labels, [key]: e.target.value })} className={`${inputCls} !w-48`} />;
  async function save(body: { appName: string | null } & Required<MenuConfig>) {
    setErr('');
    try { await api('/workspace/menu', { method: 'PUT', body: JSON.stringify(body) }); location.reload(); } catch (e) { setErr(errMsg(e)); }
  }
  const kept = () => Object.fromEntries(Object.entries(labels).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
  return (
    <section className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
      <h2 className="font-medium">App name and menu</h2>
      <p className="text-sm text-slate-500">Changes what everyone in this organization sees in the sidebar. Hiding a page does not remove anyone’s access to it; use roles for that.</p>
      <label className="block max-w-xs text-sm">App name<input maxLength={40} placeholder="GMT Business Suite" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></label>
      <ul className="space-y-1">{groups.map((g, i) => <li key={g.key}>
        <details className="rounded-md border border-slate-200 p-2"><summary className="cursor-pointer text-sm font-medium">{labels[`group:${g.key}`] || g.title}</summary>
          <div className="mt-2 space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-2"><span>Section name</span>{label(`group:${g.key}`, g.title)}
              <button type="button" className={btn2} disabled={i === 0} aria-label={`Move ${g.title} up`} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className={btn2} disabled={i === groups.length - 1} aria-label={`Move ${g.title} down`} onClick={() => move(i, 1)}>↓</button></div>
            {g.items.map((it) => <div key={it.href} className="flex flex-wrap items-center gap-2 pl-3">
              <label className="flex w-52 items-center gap-2"><input type="checkbox" disabled={FIXED.includes(it.href)} checked={!hidden.includes(it.href)} onChange={(e) => setHidden(e.target.checked ? hidden.filter((h) => h !== it.href) : [...hidden, it.href])} />{it.label}</label>
              {label(it.href, it.label)}</div>)}
          </div></details></li>)}</ul>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2"><button type="button" className={btn} onClick={() => save({ appName: name.trim() || null, hidden, labels: kept(), order })}>Save menu</button>
        <button type="button" className={btn2} onClick={() => { if (confirm('Put the app name and menu back to the defaults?')) save({ appName: null, hidden: [], labels: {}, order: [] }); }}>Reset to default</button></div>
    </section>
  );
}
