'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PRODUCT_HOME } from '@/lib/products';
import { api } from '@/lib/api';
import { useMe } from '@/lib/me';
import { Executive } from '@/components/executive';

const QUICK_ACTIONS = [
  { href: '/crm/leads', label: '+ New Lead', perm: 'crm.write', product: 'crm' },
  { href: '/books/invoices/new', label: '+ New Invoice', perm: 'books.write', product: 'books' },
  { href: '/desk/tickets', label: '+ New Ticket', perm: 'desk.write', product: 'desk' },
  { href: '/projects', label: '+ New Project', perm: 'projects.write', product: 'projects' },
  { href: '/expense', label: '+ New Expense', perm: 'expense.write', product: 'expense' },
];

function Inner() {
  const me = useMe();
  const sel = useSearchParams().get('product');
  const [usage, setUsage] = useState<Record<string, number> | null>(null);
  const [appQuery, setAppQuery] = useState('');
  const [favs, setFavs] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    if (me.permissions.includes('admin.users.read')) api('/admin/usage').then(setUsage).catch(() => {});
  }, [me]);

  useEffect(() => {
    try {
      setFavs(JSON.parse(localStorage.getItem('gm_fav_apps') || '[]'));
      setRecent(JSON.parse(localStorage.getItem('gm_recent_apps') || '[]'));
    } catch { /* ignore */ }
  }, []);

  function toggleFav(key: string) {
    const next = favs.includes(key) ? favs.filter((k) => k !== key) : [...favs, key];
    setFavs(next);
    localStorage.setItem('gm_fav_apps', JSON.stringify(next));
  }

  function recordRecent(key: string) {
    const next = [key, ...recent.filter((k) => k !== key)].slice(0, 5);
    setRecent(next);
    localStorage.setItem('gm_recent_apps', JSON.stringify(next));
  }

  const product = me.products.find((p) => p.key === sel);
  const filtered = me.products.filter((p) => p.name.toLowerCase().includes(appQuery.trim().toLowerCase()) || p.key.includes(appQuery.trim().toLowerCase()));
  const favProducts = me.products.filter((p) => favs.includes(p.key) && PRODUCT_HOME[p.key]);
  const recentProducts = recent.map((k) => me.products.find((p) => p.key === k)).filter((p): p is NonNullable<typeof p> => Boolean(p && PRODUCT_HOME[p.key]));
  const quick = QUICK_ACTIONS.filter((a) => me.permissions.includes(a.perm) && me.products.some((p) => p.key === a.product));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Global One Workspace</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">Welcome, {me.user.fullName} · Roles: {me.roles.map((r) => r.name).join(', ')}</p>
        </div>
        {quick.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <Link key={q.href} href={q.href} className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700">{q.label}</Link>
            ))}
          </div>
        )}
      </div>

      {product && <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">{product.name} is authorized for you, but its module is not built yet.</div>}

      <Executive />

      {usage && (
        <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Object.entries(usage).map(([k, v]) => (
            <div key={k} className="rounded-lg bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
              <div className="text-2xl font-semibold">{v}</div>
              <div className="text-xs text-slate-500">{k.replace(/([A-Z])/g, ' $1').toLowerCase()}</div>
            </div>
          ))}
        </section>
      )}

      {(favProducts.length > 0 || recentProducts.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {favProducts.length > 0 && (
            <section className="rounded-lg bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
              <h2 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">★ Favorite Applications</h2>
              <div className="flex flex-wrap gap-2">
                {favProducts.map((p) => (
                  <Link key={p.key} href={PRODUCT_HOME[p.key]} onClick={() => recordRecent(p.key)} className="rounded-md bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300">{p.name}</Link>
                ))}
              </div>
            </section>
          )}
          {recentProducts.length > 0 && (
            <section className="rounded-lg bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
              <h2 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">Recently Used</h2>
              <div className="flex flex-wrap gap-2">
                {recentProducts.map((p) => (
                  <Link key={p.key} href={PRODUCT_HOME[p.key]} onClick={() => recordRecent(p.key)} className="rounded-md border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">{p.name}</Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Your Applications ({filtered.length})</h2>
          <input
            type="search"
            value={appQuery}
            onChange={(e) => setAppQuery(e.target.value)}
            placeholder="Filter applications…"
            className="w-56 rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {filtered.map((p) => PRODUCT_HOME[p.key] ? (
            <div key={p.key} className="flex items-center justify-between rounded-lg bg-white p-4 ring-1 ring-slate-200 hover:ring-indigo-400 dark:bg-slate-900 dark:ring-slate-800">
              <Link href={PRODUCT_HOME[p.key]} onClick={() => recordRecent(p.key)} className="flex-1 font-medium">{p.name}</Link>
              <button type="button" aria-label={`Pin ${p.name}`} onClick={() => toggleFav(p.key)} className={`ml-2 text-sm ${favs.includes(p.key) ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}`}>★</button>
            </div>
          ) : (
            <div key={p.key} className="rounded-lg bg-slate-50 p-4 text-slate-500 ring-1 ring-slate-200">{p.name}<span className="ml-2 text-xs">not built yet</span></div>
          ))}
        </div>
      </section>
    </div>
  );
}
export default function Page() { return <Suspense><Inner /></Suspense>; }
