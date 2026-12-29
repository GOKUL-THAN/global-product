'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { card, useList } from '@/components/ui';

/** Desk tickets raised from this contact's (or account's contacts') email addresses. */
export function SupportHistory({ query }: { query: string }) {
  const { data, error } = useList(() => api(`/desk/customer-history?${query}`), [query]);
  return (
    <section className={`${card} p-4`}>
      <h2 className="mb-2 font-medium">Support history{data ? ` (${data.open} open)` : ''}</h2>
      {error ? <p className="text-sm text-faint">{error}</p> : !data ? <p className="text-sm text-faint">Loading…</p> : !data.items.length ? <p className="text-sm text-faint">No tickets</p>
        : data.items.map((t: any) => <Link key={t.id} href={`/desk/tickets/${t.id}`} className="block py-1 text-sm text-accent-text">{t.code} · {t.subject} <span className="text-faint">{t.status}</span></Link>)}
    </section>
  );
}
