'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import type { NoticeState } from '@/components/dashboard/Notice';

/** Loads a screen's data and sends its changes, reloading after each one. */
export function useDesk<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await apiRequest<T>(url);
    if (res.ok) setData(res.data);
    else setNotice({ type: 'error', message: res.error });
  }, [url]);

  useEffect(() => { load(); }, [load]);

  const send = async (body: object, done: string, method = 'POST') => {
    setBusy(true);
    setNotice(null);
    const res = await apiRequest(url, method, body);
    setNotice(res.ok ? { type: 'success', message: done } : { type: 'error', message: res.error });
    await load();
    setBusy(false);
    return res.ok;
  };

  return { data, notice, busy, send };
}
