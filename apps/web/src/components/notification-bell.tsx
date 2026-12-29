'use client';
import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api, post, session } from '@/lib/api';
import { NotificationSettings } from '@/components/notification-settings';

interface Item { id: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string }

export function NotificationBell() {
  const r = useRouter(); const path = usePathname();
  const [data, setData] = useState<{ unread: number; items: Item[] } | null>(null);
  const [open, setOpen] = useState(false); const [settings, setSettings] = useState(false);
  // A failed refresh keeps the last list; the next one retries.
  const load = useCallback(() => { api('/notifications?pageSize=10').then(setData).catch(() => {}); }, []);
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load, path]);
  // The server says when something new arrives; the timer above covers a stream that cannot connect.
  useEffect(() => {
    const stop = new AbortController();
    let retry: ReturnType<typeof setTimeout>;
    async function listen() {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/notifications/stream`, { headers: { Authorization: `Bearer ${session.access}` }, signal: stop.signal });
        const reader = res.ok ? res.body?.getReader() : null;
        const text = new TextDecoder();
        while (reader) {
          const { done, value } = await reader.read();
          if (done) break;
          if (text.decode(value, { stream: true }).includes('data: new')) load();
        }
      } catch { /* leaving the page, or offline */ }
      if (!stop.signal.aborted) retry = setTimeout(listen, 15_000);
    }
    listen();
    return () => { stop.abort(); clearTimeout(retry); };
  }, [load]);

  async function openItem(n: Item) {
    setOpen(false);
    try { await post(`/notifications/${n.id}/read`); } catch { /* still follow the link */ }
    load();
    if (n.link?.startsWith('/') && !n.link.startsWith('//')) r.push(n.link);
  }
  const unread = data?.unread ?? 0;
  return (
    <div className="relative">
      <button onClick={() => { setOpen(!open); if (!open) load(); }} aria-haspopup="menu" aria-expanded={open} aria-label={`Notifications (${unread} unread)`} className="relative rounded-md border border-slate-300 px-2 py-1">
        🔔{unread > 0 && <span className="absolute -right-2 -top-2 rounded-full bg-red-600 px-1.5 text-xs text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && <div role="menu" className="fixed inset-x-2 z-20 mt-1 rounded-md sm:absolute sm:inset-x-auto sm:right-0 sm:w-80 border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2"><span className="font-medium">Notifications</span>
          <button className="ml-auto mr-3 text-xs text-indigo-600" aria-expanded={settings} onClick={() => setSettings(!settings)}>Settings</button>
          {unread > 0 && <button className="text-xs text-indigo-600" onClick={async () => { await post('/notifications/read-all').catch(() => {}); load(); }}>Mark all as read</button>}</div>
        {settings && <NotificationSettings />}
        <ul className="max-h-96 overflow-y-auto">
          {!data?.items.length && <li className="p-4 text-center text-slate-500">You have no notifications</li>}
          {data?.items.map((n) => <li key={n.id} className="border-b border-slate-100"><button role="menuitem" onClick={() => openItem(n)} className={`block w-full px-3 py-2 text-left hover:bg-slate-100 ${n.readAt ? 'text-slate-500' : 'font-medium'}`}>
            <span className="block">{n.title}</span>{n.body && <span className="block text-xs font-normal">{n.body}</span>}
            <span className="block text-xs font-normal text-slate-400">{new Date(n.createdAt).toLocaleString()}</span></button></li>)}
        </ul>
      </div>}
    </div>
  );
}
