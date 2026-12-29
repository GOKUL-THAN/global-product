'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Badge, card, Empty, ErrorNote, inputCls, Loading } from '@/components/ui';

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

  if (err) return <main className="mx-auto max-w-3xl p-8"><ErrorNote>{err}</ErrorNote></main>;
  if (!articles) return <main className="mx-auto max-w-3xl p-8"><Loading>Loading Help Centre…</Loading></main>;

  return (
    <main className="mx-auto max-w-4xl p-6 space-y-6">
      <header className="border-b border-line pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-accent-text font-semibold">Help Centre</p>
          <h1 className="text-2xl font-bold">{orgName}</h1>
        </div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search help articles…"
          aria-label="Search help articles…"
          className={`${inputCls} sm:w-64`}
        />
      </header>

      {selected ? (
        <article className={`${card} space-y-3 break-words p-6`}>
          <button onClick={() => setSelected(null)} className="text-sm text-accent-text">← All articles</button>
          {selected.category && <span className="ms-3"><Badge>{selected.category}</Badge></span>}
          <h2 className="text-xl font-semibold">{selected.title}</h2>
          <div className="whitespace-pre-wrap text-sm text-fg leading-relaxed">{selected.body}</div>
        </article>
      ) : articles.length === 0 ? (
        <Empty>No published articles match your search.</Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {articles.map((a) => (
            <button
              key={a.id}
              onClick={() => setSelected(a)}
              className="rounded-xl bg-surface p-4 text-start ring-1 ring-line hover:ring-accent transition"
            >
              {a.category && <span className="text-xs font-medium text-accent-text">{a.category}</span>}
              <h2 className="font-semibold text-fg mt-0.5">{a.title}</h2>
              <p className="mt-1 line-clamp-2 text-xs text-faint">{a.body}</p>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
