'use client';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useList, ErrorNote, Loading } from '@/components/ui';
import { emptyQuote, QuoteEditor } from '@/components/quote-editor';

function New() {
  const r = useRouter(); const dealId = useSearchParams().get('dealId') ?? '';
  const { data, error } = useList<any>(() => api('/crm/deals?pageSize=100'), []);
  if (error) return <ErrorNote>{error}</ErrorNote>; if (!data) return <Loading />;
  const open = data.items.filter((d: any) => d.stage !== 'WON' && d.stage !== 'LOST');
  return <div className="max-w-4xl space-y-4"><h1 className="text-2xl font-semibold">New quote</h1><QuoteEditor initial={emptyQuote(dealId)} deals={open} onSaved={(id) => r.push(`/crm/quotes/${id}`)} /></div>;
}
export default function Page() { return <Suspense fallback={<Loading />}><New /></Suspense>; }
