'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { formatDateTime } from '@/lib/dates';

interface SessionRow {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  lastSeenAt: string;
  current: boolean;
}

/** "Chrome on Windows" is enough to recognise a device. */
function deviceName(agent: string | null): string {
  if (!agent) return 'Unknown device';
  const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : 'Browser';
  const system = /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iPhone or iPad' : /Windows/.test(agent) ? 'Windows' : /Mac OS/.test(agent) ? 'Mac' : /Linux/.test(agent) ? 'Linux' : 'another system';
  return `${browser} on ${system}`;
}

export default function SessionsPanel() {
  const [rows, setRows] = useState<SessionRow[]>([]);

  const load = useCallback(() => {
    apiRequest<{ sessions: SessionRow[] }>('/api/account/sessions').then((res) => {
      if (res.ok) setRows(res.data.sessions);
    });
  }, []);
  useEffect(load, [load]);

  const end = async (id?: string) => {
    await apiRequest('/api/account/sessions', 'DELETE', id ? { id } : {});
    load();
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-gray-900">Where you are signed in</p>
        {rows.length > 1 && (
          <button type="button" onClick={() => end()} className="btn-secondary text-xs px-3 py-1.5">Sign out all other devices</button>
        )}
      </div>
      <ul className="divide-y divide-gray-100">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <p className="text-gray-900">{deviceName(row.userAgent)}{row.current && <span className="ml-2 text-xs font-semibold text-emerald-700">This device</span>}</p>
              <p className="text-xs text-gray-500">{row.ipAddress ?? 'Unknown address'} · last used {formatDateTime(row.lastSeenAt)}</p>
            </div>
            {!row.current && <button type="button" onClick={() => end(row.id)} className="tap text-xs font-semibold text-red-700 hover:underline">Sign out</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
