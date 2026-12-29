'use client';
import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { api, ApiError, post, session } from '@/lib/api';
import { MeCtx, type Me } from '@/lib/me';
import { PRODUCT_HOME } from '@/lib/products';
import { btn2, ErrorNote, Loading, Toasts } from '@/components/ui';
import { NotificationBell } from '@/components/notification-bell';
import { GlobalSearch, useOverlayFocus } from '@/components/global-search';
import { applyBrand } from '@/lib/brand';
import { LanguagePicker } from '@/components/i18n';
import { getLocale, t, LOCALES, changeLocale, type Locale } from '@/lib/i18n';
import { setTimeZone } from '@/lib/format';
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
  const drawer = useOverlayFocus(navOpen, () => setNavOpen(false));
  // The drawer only exists on narrow screens; widening the window closes it so focus is not held by a hidden panel.
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 768px)');
    const shut = () => wide.matches && setNavOpen(false);
    wide.addEventListener('change', shut);
    return () => wide.removeEventListener('change', shut);
  }, []);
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
    api<Me>('/auth/me').then((m) => {
      if (!live) return;
      const org = m.organizations.find((o) => o.id === m.organizationId);
      setTimeZone(m.user.timeZone ?? org?.timeZone);
      // The account's language (or the organization's) beats this device's, once.
      const wanted = (m.user.locale ?? org?.locale) as Locale | null | undefined;
      if (wanted && wanted in LOCALES && wanted !== getLocale()) return changeLocale(wanted);
      setMe(m);
    }).catch((e) => {
      if (!live) return; // the page is being left (navigation aborts in-flight requests) — never touch the session
      // Only a definitive 401 (after a failed token refresh) ends the session; network/server errors must not log the user out.
      if (e instanceof ApiError && e.status === 401) { session.clear(); r.replace('/login'); } else setLoadErr(e instanceof Error ? e.message : 'Could not load your account');
    });
    return () => { live = false; };
  }, [r, tries]);
  // The API refuses everything else until two-factor is set up, so take the person there.
  useEffect(() => { if (me?.mfaRequired && path !== '/settings/security') r.replace('/settings/security'); }, [me, path, r]);
  if (!me && loadErr) return <div className="p-8"><ErrorNote>{loadErr}</ErrorNote><button className="mt-2 text-accent-text" onClick={() => { setLoadErr(''); setTries(tries + 1); }}>Retry</button></div>;
  if (!me) return <div className="p-8 text-faint" role="status"><p>Loading…</p>{slow && <p className="mt-2 text-sm">The server is taking longer than usual. The first request after a quiet period can take up to half a minute. <button className="underline" onClick={() => location.reload()}>Reload</button></p>}</div>;
  async function logout() { try { await post('/auth/logout'); } finally { session.clear(); r.replace('/login'); } }
  async function switchOrg(id: string) { session.set(await post('/auth/switch-org', { organizationId: id })); location.reload(); }
  const link = (href: string, label: string) => <Link href={href} onClick={() => setNavOpen(false)} className={`block rounded-md px-3 py-2 text-sm ${path === href ? 'bg-accent-soft text-accent-text font-medium' : 'text-fg hover:bg-subtle'}`}>{label}</Link>;
  const navContent = (inDrawer: boolean) => (
    <>
      <div className="flex items-center justify-between px-3 py-2 font-semibold"><span>{custom.appName || 'GMT Business Suite'}</span>{inDrawer && <button type="button" aria-label="Close navigation" onClick={() => setNavOpen(false)} className="text-faint">✕</button>}</div>
      <nav className="mt-2 space-y-1">{applyMenu(navGroups(me), custom.menu).map((g) => <Fragment key={g.key}>
        {g.title && <p className="px-3 pt-4 text-xs uppercase text-faint">{g.title}</p>}
        {g.items.map((i) => <Fragment key={i.href}>{link(i.href, i.label)}</Fragment>)}
      </Fragment>)}</nav>
    </>
  );
  return (
    <MeCtx.Provider value={me}>
      <Toasts />
      <a href="#main" className="sr-only rounded-md bg-surface text-sm text-accent-text shadow-lg focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:px-3 focus:py-2">Skip to content</a>
      <div className="flex min-h-screen">
        <aside className="no-print hidden md:block w-56 shrink-0 border-e border-line bg-surface p-3">
          {navContent(false)}
        </aside>
        {navOpen && (
          <div className="fixed inset-0 z-30 flex md:hidden bg-overlay" onClick={() => setNavOpen(false)}>
            <div ref={drawer} role="dialog" aria-modal="true" aria-label="Navigation" className="w-64 max-w-[80vw] overflow-y-auto border-e border-line bg-surface p-3" onClick={(e) => e.stopPropagation()}>
              {navContent(true)}
            </div>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <header className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 md:px-6 py-3">
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Open navigation" onClick={() => setNavOpen(true)} className="md:hidden rounded-md border border-line-strong px-2.5 py-1.5 text-sm">☰</button>
              <div className="relative">
                <button onClick={() => setOpen(!open)} aria-haspopup="menu" className={btn2}>Products ({me.products.length}) ▾</button>
                {open && <ul role="menu" className="absolute z-10 mt-1 w-56 rounded-md border bg-surface p-1 shadow-lg">
                  {me.products.map((p) => <li key={p.key}><Link role="menuitem" onClick={() => setOpen(false)} className="block rounded px-3 py-1.5 text-sm hover:bg-subtle" href={PRODUCT_HOME[p.key] ?? `/dashboard?product=${p.key}`}>{p.name}</Link></li>)}</ul>}
              </div>
              <GlobalSearch />
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-3 text-sm">
              <button type="button" onClick={toggleDark} aria-label="Dark mode" aria-pressed={dark} className="rounded-md border border-line-strong px-2.5 py-1 text-xs">{dark ? '☀ Light' : '🌙 Dark'}</button>
              <NotificationBell key={me.organizationId} />
              <LanguagePicker />
              <select aria-label="Organization" value={me.organizationId} onChange={(e) => switchOrg(e.target.value)} className="max-w-40 rounded-md border border-line-strong px-2 py-1 sm:max-w-56">
                {me.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
              <span className="text-muted">{me.user.fullName}</span>
              <button onClick={logout} className="text-accent-text">Sign out</button>
            </div>
          </header>
          {!me.user.emailVerified && <div role="region" aria-label="Verification banner" className="flex flex-wrap items-center justify-between gap-2 bg-warn-soft px-4 py-2 text-sm text-warn md:px-6"><span>Please verify your email address.</span><button className="underline" onClick={async () => { try { const r = await post('/auth/resend-verification'); alert(r.message); } catch (e) { alert((e as Error).message); } }}>Resend verification email</button></div>}
          <main id="main" tabIndex={-1} className="p-4 md:p-6">{children}</main>
        </div>
      </div>
    </MeCtx.Provider>
  );
}
