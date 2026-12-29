'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { Badge, Empty, Loading } from '@/components/ui';

interface SearchHit {
  product: string;
  type: string;
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

/** Dialog keyboard behaviour for the shell's overlays: focus moves in, Tab stays inside, Escape closes, focus returns. */
export function useOverlayFocus(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const box = ref.current;
    if (!open || !box) return;
    const before = document.activeElement as HTMLElement | null;
    const items = () => [...box.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])')];
    (box.querySelector<HTMLElement>('input') ?? items()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close.current();
      if (e.key !== 'Tab') return;
      const all = items(), first = all[0], last = all[all.length - 1], at = document.activeElement;
      if (!first) return;
      if (!box.contains(at) || (e.shiftKey ? at === first : at === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus(); };
  }, [open]);
  return ref;
}

export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const dialog = useOverlayFocus(open, () => setOpen(false));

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
        <div className="fixed inset-0 z-40 bg-overlay p-4 pt-20" onClick={() => setOpen(false)}>
          <div
            ref={dialog}
            role="dialog"
            aria-modal="true"
            aria-label="Global search"
            className="mx-auto max-w-xl rounded-xl bg-surface shadow-2xl ring-1 ring-line overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center border-b border-line px-4 py-3">
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, Math.min(results.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))); }
                  else if (e.key === 'Enter' && results[active]) { e.preventDefault(); go(results[active]); } // focus moves on close; Enter must not follow it
                }}
                placeholder="Search records across your products…"
                aria-label="Search records across your products…"
                className="w-full min-w-0 bg-transparent text-sm focus:outline-none"
              />
              <button onClick={() => setOpen(false)} className="ms-2 text-xs text-faint hover:text-muted">ESC</button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-line">
              {q.trim().length < 2 ? (
                <div className="p-4 text-center text-xs text-faint">
                  <p>Type at least 2 characters to search across your enabled products.</p>
                  {recent.length > 0 && <p className="mt-2 flex flex-wrap justify-center gap-2">Recent: {recent.map((r) => <button key={r} type="button" className="underline" onClick={() => setQ(r)}>{r}</button>)}</p>}
                </div>
              ) : loading ? (
                <Loading>Searching…</Loading>
              ) : results.length === 0 ? (
                <Empty>No matching records found.</Empty>
              ) : (
                results.map((hit, i) => (
                  <button
                    key={`${hit.product}-${hit.type}-${hit.id}`}
                    type="button"
                    onClick={() => go(hit)}
                    aria-current={i === active}
                    ref={i === active ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                    className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-start hover:bg-subtle ${i === active ? 'bg-subtle' : ''}`}
                  >
                    <div className="min-w-0 break-words">
                      <p className="text-sm font-medium text-fg">{hit.title}</p>
                      <p className="text-xs text-faint">{hit.subtitle}</p>
                    </div>
                    <Badge tone="accent">
                      {hit.product} · {hit.type}
                    </Badge>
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
