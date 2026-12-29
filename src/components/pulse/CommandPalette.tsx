'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Search } from 'lucide-react';

export interface PaletteItem { label: string; href: string; group?: string }

/** Ctrl+K (or ⌘K): type a few letters to jump to any page of the portal. */
export default function CommandPalette({ items, className }: { items: PaletteItem[]; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((value) => !value);
      } else if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => { if (open) { setQuery(''); setSelected(0); input.current?.focus(); } }, [open]);

  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((item) => words.every((word) => `${item.label} ${item.group ?? ''}`.toLowerCase().includes(word)));
  }, [items, query]);

  const go = (item?: PaletteItem) => {
    if (!item) return;
    setOpen(false);
    router.push(item.href);
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Search pages (Ctrl+K)" title="Search pages (Ctrl+K)" className={className ?? 'flex h-9 items-center gap-2 rounded-lg border border-gray-200 px-2.5 text-xs font-semibold text-gray-500 hover:border-brand-300 hover:text-brand-700'}>
        <Search className="h-4 w-4" aria-hidden="true" />
        <kbd className="hidden font-sans md:inline">Ctrl K</kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-[80] flex items-start justify-center bg-slate-950/60 p-4 pt-[12vh] backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div role="dialog" aria-label="Search pages" className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <input
              ref={input}
              value={query}
              placeholder="Where do you want to go?"
              aria-label="Page name"
              className="w-full border-0 border-b border-gray-100 px-4 py-4 text-sm text-gray-900 outline-none"
              onChange={(event) => { setQuery(event.target.value); setSelected(0); }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') { event.preventDefault(); setSelected((n) => Math.min(n + 1, matches.length - 1)); }
                if (event.key === 'ArrowUp') { event.preventDefault(); setSelected((n) => Math.max(n - 1, 0)); }
                if (event.key === 'Enter') go(matches[selected]);
              }}
            />
            <ul className="max-h-[50vh] overflow-y-auto p-2">
              {matches.map((item, index) => (
                <li key={item.href}>
                  <button type="button" onClick={() => go(item)} onMouseEnter={() => setSelected(index)} className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${index === selected ? 'bg-blue-600 text-white' : 'text-gray-700'}`}>
                    <span>{item.label}</span>
                    {item.group && <span className="text-xs opacity-60">{item.group}</span>}
                  </button>
                </li>
              ))}
              {!matches.length && <li className="px-3 py-6 text-center text-sm text-gray-500">No page matches that.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
