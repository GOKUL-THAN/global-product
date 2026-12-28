'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { ADMIN_ERROR } from '@/lib/adminFetch';

export default function AdminErrorToast() {
  const [message, setMessage] = useState('');

  useEffect(() => {
    const show = (event: Event) => setMessage((event as CustomEvent<string>).detail);
    window.addEventListener(ADMIN_ERROR, show);
    return () => window.removeEventListener(ADMIN_ERROR, show);
  }, []);

  if (!message) return null;
  return (
    <div role="alert" className="fixed inset-x-4 top-4 z-[100] mx-auto flex max-w-lg items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 shadow-lg">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="flex-1">{message}</span>
      <button type="button" onClick={() => setMessage('')} aria-label="Dismiss message" className="p-1">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
