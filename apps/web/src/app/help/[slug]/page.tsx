'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';

interface Article {
  id: string;
  title: string;
  body: string;
  category?: string | null;
  updatedAt: string;
}

export default function PublicHelpPage() {
  const { slug } = useParams<{ slug: string }>();
  const [orgName, setOrgName] = useState('');
  const [articles, setArticles] = useState<Article[] | null>(null);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Article | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const res = await api<{ organization: { name: string }; articles: Article[] }>(
          `/public/help/${encodeURIComponent(slug)}?q=${encodeURIComponent(q)}`,
          { auth: false },
        );
        setOrgName(res.organization.name);
        setArticles(res.articles);
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Help centre not found');
      }
    }, 150);
    return () => clearTimeout(t);
  }, [slug, q]);

  if (err) return <main className="mx-auto max-w-3xl p-8"><p role="alert" className="text-red-600">{err}</p></main>;
  if (!articles) return <main className="mx-auto max-w-3xl p-8 text-slate-500">Loading Help Centre…</main>;

  return (
    <main className="mx-auto max-w-4xl p-6 space-y-6">
      <header className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-indigo-600 font-semibold">Help Centre</p>
          <h1 className="text-2xl font-bold">{orgName}</h1>
        </div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search help articles…"
          className="w-64 rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </header>

      {selected ? (
        <article className="rounded-xl bg-white p-6 ring-1 ring-slate-200 space-y-3">
          <button onClick={() => setSelected(null)} className="text-sm text-indigo-600">← All articles</button>
          {selected.category && <span className="ml-3 rounded bg-slate-100 px-2 py-0.5 text-xs">{selected.category}</span>}
          <h2 className="text-xl font-semibold">{selected.title}</h2>
          <div className="whitespace-pre-wrap text-sm text-slate-700 leading-relaxed">{selected.body}</div>
        </article>
      ) : articles.length === 0 ? (
        <p className="text-sm text-slate-500">No published articles match your search.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {articles.map((a) => (
            <button
              key={a.id}
              onClick={() => setSelected(a)}
              className="rounded-xl bg-white p-4 text-left ring-1 ring-slate-200 hover:ring-indigo-400 transition"
            >
              {a.category && <span className="text-xs font-medium text-indigo-600">{a.category}</span>}
              <h2 className="font-semibold text-slate-900 mt-0.5">{a.title}</h2>
              <p className="mt-1 line-clamp-2 text-xs text-slate-500">{a.body}</p>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
