'use client';
import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { api, ApiError, post, session } from '@/lib/api';
import { MeCtx, type Me } from '@/lib/me';
import { PRODUCT_HOME } from '@/lib/products';
import { NotificationBell } from '@/components/notification-bell';
import { GlobalSearch } from '@/components/global-search';
import { applyBrand } from '@/lib/brand';
import { applyMenu, navGroups, type MenuConfig } from '@/lib/nav';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const r = useRouter(); const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false); const [navOpen, setNavOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [loadErr, setLoadErr] = useState(''); const [tries, setTries] = useState(0);
  const [slow, setSlow] = useState(false);
  const [custom, setCustom] = useState<{ appName?: string | null; menu?: MenuConfig | null }>({});
  useEffect(() => { const t = setTimeout(() => setSlow(true), 4000); return () => clearTimeout(t); }, []);
  useEffect(() => {
    // Until someone picks a theme here, follow the device's.
    const choice = localStorage.getItem('gm_theme');
    const saved = choice ? choice === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    setDark(saved);
    document.documentElement.classList.toggle('dark', saved);
  }, []);
  function toggleDark() {
    const next = !dark;
    setDark(next);
    localStorage.setItem('gm_theme', next ? 'dark' : 'light');
    document.documentElement.classList.toggle('dark', next);
  }
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  useEffect(() => {
    if (!me) return;
    api('/workspace/branding').then((b) => { applyBrand(b.brandColor); setCustom(b); }).catch(() => {});
  }, [me]);
  useEffect(() => {
    let live = true;
    api<Me>('/auth/me').then((m) => live && setMe(m)).catch((e) => {
      if (!live) return; // the page is being left (navigation aborts in-flight requests) — never touch the session
      // Only a definitive 401 (after a failed token refresh) ends the session; network/server errors must not log the user out.
      if (e instanceof ApiError && e.status === 401) { session.clear(); r.replace('/login'); } else setLoadErr(e instanceof Error ? e.message : 'Could not load your account');
    });
    return () => { live = false; };
  }, [r, tries]);
  // The API refuses everything else until two-factor is set up, so take the person there.
  useEffect(() => { if (me?.mfaRequired && path !== '/settings/security') r.replace('/settings/security'); }, [me, path, r]);
  if (!me && loadErr) return <div className="p-8"><p role="alert" className="text-red-600">{loadErr}</p><button className="mt-2 text-indigo-600" onClick={() => { setLoadErr(''); setTries(tries + 1); }}>Retry</button></div>;
  if (!me) return <div className="p-8 text-slate-500" role="status"><p>Loading…</p>{slow && <p className="mt-2 text-sm">The server is taking longer than usual. The first request after a quiet period can take up to half a minute. <button className="underline" onClick={() => location.reload()}>Reload</button></p>}</div>;
  async function logout() { try { await post('/auth/logout'); } finally { session.clear(); r.replace('/login'); } }
  async function switchOrg(id: string) { session.set(await post('/auth/switch-org', { organizationId: id })); location.reload(); }
  const link = (href: string, label: string) => <Link href={href} onClick={() => setNavOpen(false)} className={`block rounded-md px-3 py-2 text-sm ${path === href ? 'bg-indigo-50 text-indigo-700 font-medium dark:bg-indigo-950 dark:text-indigo-300' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{label}</Link>;
  const navContent = (
    <>
      <div className="flex items-center justify-between px-3 py-2 font-semibold"><span>{custom.appName || 'GMT Business Suite'}</span><button type="button" onClick={() => setNavOpen(false)} className="md:hidden text-slate-500">✕</button></div>
      <nav className="mt-2 space-y-1">{applyMenu(navGroups(me), custom.menu).map((g) => <Fragment key={g.key}>
        {g.title && <p className="px-3 pt-4 text-xs uppercase text-slate-400">{g.title}</p>}
        {g.items.map((i) => <Fragment key={i.href}>{link(i.href, i.label)}</Fragment>)}
      </Fragment>)}</nav>
    </>
  );
  return (
    <MeCtx.Provider value={me}>
      <div className="flex min-h-screen">
        <aside className="no-print hidden md:block w-56 shrink-0 border-r border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          {navContent}
        </aside>
        {navOpen && (
          <div className="fixed inset-0 z-30 flex md:hidden bg-black/40" onClick={() => setNavOpen(false)}>
            <aside className="w-64 max-w-[80vw] overflow-y-auto border-r border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
              {navContent}
            </aside>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <header className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 md:px-6 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Open navigation" onClick={() => setNavOpen(true)} className="md:hidden rounded-md border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700">☰</button>
              <div className="relative">
                <button onClick={() => setOpen(!open)} aria-haspopup="menu" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700">Products ({me.products.length}) ▾</button>
                {open && <ul role="menu" className="absolute z-10 mt-1 w-56 rounded-md border bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  {me.products.map((p) => <li key={p.key}><Link role="menuitem" onClick={() => setOpen(false)} className="block rounded px-3 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-800" href={PRODUCT_HOME[p.key] ?? `/dashboard?product=${p.key}`}>{p.name}</Link></li>)}</ul>}
              </div>
              <GlobalSearch />
            </div>
            <div className="flex items-center gap-3 text-sm">
              <button type="button" onClick={toggleDark} aria-label="Dark mode" aria-pressed={dark} className="rounded-md border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700">{dark ? '☀ Light' : '🌙 Dark'}</button>
              <NotificationBell key={me.organizationId} />
              <select aria-label="Organization" value={me.organizationId} onChange={(e) => switchOrg(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">
                {me.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
              <span className="text-slate-600">{me.user.fullName}</span>
              <button onClick={logout} className="text-indigo-600">Sign out</button>
            </div>
          </header>
          {!me.user.emailVerified && <div role="region" aria-label="Verification banner" className="flex items-center justify-between bg-amber-50 px-6 py-2 text-sm text-amber-900"><span>Please verify your email address.</span><button className="underline" onClick={async () => { try { const r = await post('/auth/resend-verification'); alert(r.message); } catch (e) { alert((e as Error).message); } }}>Resend verification email</button></div>}
          <div className="p-6">{children}</div>
        </div>
      </div>
    </MeCtx.Provider>
  );
}
