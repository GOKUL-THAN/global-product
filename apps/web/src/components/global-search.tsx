'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';

interface SearchHit {
  product: string;
  type: string;
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => { if (open) setRecent(JSON.parse(sessionStorage.getItem('gm_search') ?? '[]')); }, [open]);
  useEffect(() => { setActive(0); }, [results]);

  function go(hit: SearchHit) {
    sessionStorage.setItem('gm_search', JSON.stringify([q.trim(), ...recent.filter((r) => r !== q.trim())].slice(0, 5)));
    setOpen(false);
    setQ('');
    router.push(hit.href);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }
    let stale = false; // a slower, older request must not overwrite newer results
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api<{ results: SearchHit[] }>(`/search?q=${encodeURIComponent(trimmed)}`);
        if (!stale) setResults(res.results);
      } catch {
        if (!stale) setResults([]);
      } finally {
        if (!stale) setLoading(false);
      }
    }, 200);
    return () => { stale = true; clearTimeout(t); };
  }, [q, open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search everything"
        className="flex items-center gap-2 rounded-md border border-line-strong px-3 py-1.5 text-sm text-faint hover:bg-subtle"
      >
        <span>Search<span className="hidden sm:inline">…</span></span>
        <kbd className="hidden sm:inline rounded bg-subtle px-1.5 py-0.5 text-xs text-faint">Ctrl K</kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-40 bg-black/40 p-4 pt-20" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Global search"
            className="mx-auto max-w-xl rounded-xl bg-surface shadow-2xl ring-1 ring-line overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center border-b border-line px-4 py-3">
              <input
                autoFocus
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, Math.min(results.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))); }
                  else if (e.key === 'Enter' && results[active]) go(results[active]);
                }}
                placeholder="Search records across your products…"
                className="w-full bg-transparent text-sm focus:outline-none"
              />
              <button onClick={() => setOpen(false)} className="ml-2 text-xs text-faint hover:text-muted">ESC</button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-line">
              {q.trim().length < 2 ? (
                <div className="p-4 text-center text-xs text-faint">
                  <p>Type at least 2 characters to search across your enabled products.</p>
                  {recent.length > 0 && <p className="mt-2 space-x-2">Recent: {recent.map((r) => <button key={r} type="button" className="underline" onClick={() => setQ(r)}>{r}</button>)}</p>}
                </div>
              ) : loading ? (
                <p className="p-4 text-center text-xs text-faint">Searching…</p>
              ) : results.length === 0 ? (
                <p className="p-4 text-center text-xs text-faint">No matching records found.</p>
              ) : (
                results.map((hit, i) => (
                  <button
                    key={`${hit.product}-${hit.type}-${hit.id}`}
                    type="button"
                    onClick={() => go(hit)}
                    aria-current={i === active}
                    ref={i === active ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                    className={`flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-subtle ${i === active ? 'bg-subtle' : ''}`}
                  >
                    <div>
                      <p className="text-sm font-medium text-fg">{hit.title}</p>
                      <p className="text-xs text-faint">{hit.subtitle}</p>
                    </div>
                    <span className="rounded bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-text">
                      {hit.product} · {hit.type}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
