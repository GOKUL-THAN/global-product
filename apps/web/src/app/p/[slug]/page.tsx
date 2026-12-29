'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { btn, errMsg } from '@/components/ui';

export default function LandingPage() {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api(`/public/pages/${slug}`, { auth: false }).then(setPage).catch((e) => setErr(errMsg(e))); }, [slug]);
  if (!page) return <p role={err ? 'alert' : undefined} className="p-10 text-center text-slate-600">{err || 'Loading…'}</p>;
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-8 text-center">
      <h1 className="text-3xl font-semibold">{page.headline}</h1>
      <p className="whitespace-pre-wrap text-slate-700">{page.body}</p>
      {page.formToken && <a className={btn} href={`/f/${page.formToken}`}>{page.buttonLabel || 'Get in touch'}</a>}
    </main>
  );
}
