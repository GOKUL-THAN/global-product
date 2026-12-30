'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Loading, setBaseCurrency } from '@/components/ui';

/** Amounts on Books screens are shown in the company's base currency. */
export default function BooksLayout({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    // If this fails (no access, offline) the page itself reports it; rupees are the default.
    api<any>('/books/entity').then((e) => { if (live) setBaseCurrency(e.baseCurrency); }).catch(() => {}).finally(() => { if (live) setReady(true); });
    return () => { live = false; setBaseCurrency('INR'); };
  }, []);
  return ready ? <>{children}</> : <Loading />;
}
