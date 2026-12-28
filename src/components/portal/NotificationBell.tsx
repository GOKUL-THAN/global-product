'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';

export const NOTIFICATIONS_CHANGED = 'gma:notifications-changed';

export default function NotificationBell({ href }: { href: string }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    const res = await apiRequest<{ unread: number }>('/api/notifications?count=1');
    if (res.ok) setUnread(res.data.unread);
  }, []);

  useEffect(() => {
    load();
    window.addEventListener(NOTIFICATIONS_CHANGED, load);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, load);
  }, [load, pathname]);

  return (
    <Link
      href={href}
      className="relative flex h-10 w-10 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100"
      aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
    >
      <Bell className="h-5 w-5" aria-hidden="true" />
      {unread > 0 && (
        <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </Link>
  );
}
