'use client';

import { useEffect, useRef } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

export type NoticeState = { type: 'success' | 'error'; message: string } | null;

export default function Notice({ notice }: { notice: NoticeState }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [notice]);

  if (!notice) return null;
  const isError = notice.type === 'error';
  const Icon = isError ? AlertCircle : CheckCircle2;
  return (
    <div
      ref={ref}
      role={isError ? 'alert' : 'status'}
      className={`scroll-mt-20 rounded-xl border px-4 py-3 text-xs flex items-start gap-2 ${
        isError ? 'bg-red-50 border-red-200 text-red-700' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
      }`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span>{notice.message}</span>
    </div>
  );
}
