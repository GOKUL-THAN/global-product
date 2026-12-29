'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import { formatDateTime } from '@/lib/dates';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import NotificationPreferences from '@/components/account/NotificationPreferences';
import { NOTIFICATIONS_CHANGED } from '@/components/portal/NotificationBell';

interface NotifItem {
  id: string;
  title: string;
  message: string;
  type: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationList({ title, subtitle }: { title: string; subtitle: string }) {
  const [items, setItems] = useState<NotifItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<NoticeState>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<{ notifications: NotifItem[] }>('/api/notifications');
    if (res.ok) setItems(res.data.notifications || []);
    else setNotice({ type: 'error', message: res.error });
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (body: { id: string } | { markAllRead: true }) => {
    const res = await apiRequest('/api/notifications', 'PATCH', body);
    if (res.ok) {
      load();
      window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
    }
    else setNotice({ type: 'error', message: res.error });
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-gray-900">{title}</h1>
          <p className="text-sm text-gray-500 mt-1">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => markRead({ markAllRead: true })}
          disabled={!items.some((n) => !n.isRead)}
          className="btn-secondary text-xs px-4 py-2 disabled:opacity-40"
        >
          <CheckCheck className="w-4 h-4" /> Mark All Read
        </button>
      </div>

      <Notice notice={notice} />

      <NotificationPreferences />

      {loading ? (
        <div className="card p-10 text-center"><Loader2 className="w-6 h-6 animate-spin text-brand-600 mx-auto" /></div>
      ) : items.length === 0 ? (
        <div className="card p-10 text-center text-gray-500">
          <Bell className="w-10 h-10 text-brand-600 mx-auto mb-3" />
          You have no notifications yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div key={n.id} className={`card p-5 flex items-start justify-between gap-4 ${n.isRead ? 'opacity-75' : 'border-l-4 border-l-brand-600'}`}>
              <div className="min-w-0">
                <h2 className="font-semibold text-sm text-gray-900">{n.title}</h2>
                <p className="text-xs text-gray-600 mt-1">{n.message}</p>
                <div className="flex gap-4 mt-2">
                  {n.link && (
                    <Link
                      href={n.link}
                      onClick={() => !n.isRead && markRead({ id: n.id })}
                      className="text-xs font-semibold text-brand-700 hover:underline"
                    >
                      Open →
                    </Link>
                  )}
                  {!n.isRead && (
                    <button type="button" onClick={() => markRead({ id: n.id })} className="text-xs font-semibold text-gray-500 hover:underline">
                      Mark read
                    </button>
                  )}
                </div>
              </div>
              <span className="text-[11px] text-gray-400 shrink-0">{formatDateTime(n.createdAt)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
