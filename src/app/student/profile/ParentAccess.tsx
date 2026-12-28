'use client';

import { useCallback, useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface ParentLink {
  id: string;
  verified: boolean;
  parent: { user: { firstName: string; lastName: string; email: string } };
}

export default function ParentAccess() {
  const [links, setLinks] = useState<ParentLink[]>([]);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    const res = await apiRequest<{ links: ParentLink[] }>('/api/student/parent-links');
    if (res.ok) setLinks(res.data.links);
    else setNotice({ type: 'error', message: res.error });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (link: ParentLink, decision: 'APPROVE' | 'REMOVE') => {
    const name = `${link.parent.user.firstName} ${link.parent.user.lastName}`;
    if (decision === 'REMOVE' && !window.confirm(`Stop ${name} from seeing your records?`)) return;
    setBusyId(link.id);
    const res = await apiRequest('/api/student/parent-links', 'PATCH', { linkId: link.id, decision });
    setBusyId('');
    setNotice(res.ok
      ? { type: 'success', message: decision === 'APPROVE' ? `${name} can now see your progress.` : `${name} no longer has access.` }
      : { type: 'error', message: res.error });
    if (res.ok) load();
  };

  return (
    <div id="parent-access" className="card p-6 space-y-3">
      <h2 className="text-sm font-display font-bold text-gray-900 flex items-center gap-2">
        <Users className="w-4 h-4 text-brand-600" /> Parent / Guardian Access
      </h2>
      <p className="text-xs text-gray-500">A parent can see your attendance, results and fees only after you approve the request.</p>
      <Notice notice={notice} />
      {links.length === 0 ? (
        <p className="text-xs text-gray-500">No parent has requested access.</p>
      ) : (
        links.map((link) => (
          <div key={link.id} className="p-3 rounded-xl border border-gray-100 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-gray-900">{link.parent.user.firstName} {link.parent.user.lastName}</p>
              <p className="text-xs text-gray-500">{link.parent.user.email} · {link.verified ? 'Has access' : 'Waiting for your approval'}</p>
            </div>
            <div className="flex gap-2">
              {!link.verified && (
                <button type="button" disabled={busyId === link.id} onClick={() => decide(link, 'APPROVE')} className="btn-primary text-xs px-3 py-1.5">
                  Approve
                </button>
              )}
              <button type="button" disabled={busyId === link.id} onClick={() => decide(link, 'REMOVE')} className="btn-secondary text-xs px-3 py-1.5">
                {link.verified ? 'Remove access' : 'Decline'}
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
