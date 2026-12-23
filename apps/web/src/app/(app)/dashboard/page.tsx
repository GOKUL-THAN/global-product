'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PRODUCT_HOME } from '@/lib/products';
import { api } from '@/lib/api';
import { useMe } from '@/lib/me';

function Inner() {
  const me = useMe(); const sel = useSearchParams().get('product');
  const [usage, setUsage] = useState<Record<string, number> | null>(null);
  useEffect(() => { if (me.permissions.includes('admin.users.read')) api('/admin/usage').then(setUsage).catch(() => {}); }, [me]);
  const product = me.products.find((p) => p.key === sel);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Welcome, {me.user.fullName}</h1>
      <p className="text-sm text-slate-600">Roles: {me.roles.map((r) => r.name).join(', ')}</p>
      {product && <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">{product.name} is authorized for you, but its module is not built yet (see TASK_TRACKER.md).</div>}
      {usage && <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {Object.entries(usage).map(([k, v]) => <div key={k} className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><div className="text-2xl font-semibold">{v}</div><div className="text-xs text-slate-500">{k.replace(/([A-Z])/g, ' $1').toLowerCase()}</div></div>)}</section>}
      <section><h2 className="mb-2 font-medium">Your products</h2>
        <div className="grid gap-3 md:grid-cols-3">{me.products.map((p) => PRODUCT_HOME[p.key]
          ? <Link key={p.key} href={PRODUCT_HOME[p.key]} className="rounded-lg bg-white p-4 ring-1 ring-slate-200 hover:ring-indigo-400">{p.name}</Link>
          : <div key={p.key} className="rounded-lg bg-slate-50 p-4 text-slate-500 ring-1 ring-slate-200">{p.name}<span className="ml-2 text-xs">not built yet</span></div>)}</div></section>
    </div>
  );
}
export default function Page() { return <Suspense><Inner /></Suspense>; }
