'use client';

import { useEffect, useState } from 'react';
import { Users, Plus, CheckCircle2, Clock } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface ChildLink {
  id: string;
  verified: boolean;
  student: {
    id: string;
    stream: string | null;
    school: string | null;
    user: { firstName: string; lastName: string; email: string };
  };
}

export default function ParentChildrenPage() {
  const [children, setChildren] = useState<ChildLink[]>([]);
  const [studentEmail, setStudentEmail] = useState('');
  const [pending, setPending] = useState<{ id: string; email: string }[]>([]);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [sending, setSending] = useState(false);

  const load = async () => {
    const res = await apiRequest<{ children: ChildLink[]; pending: { id: string; email: string }[] }>('/api/parent/children');
    if (res.ok) {
      setChildren(res.data.children || []);
      setPending(res.data.pending || []);
    } else setNotice({ type: 'error', message: res.error });
  };

  useEffect(() => {
    load();
  }, []);

  const linkChild = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSending(true);
    const res = await apiRequest('/api/parent/children', 'POST', { studentEmail });
    setSending(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: 'Request sent. Ask your child to approve it from their profile page.' });
    setStudentEmail('');
    load();
  };

  const removeLink = async (id: string, label: string) => {
    if (!window.confirm(`Remove ${label}?`)) return;
    const res = await apiRequest(`/api/parent/children?id=${id}`, 'DELETE');
    if (!res.ok) setNotice({ type: 'error', message: res.error });
    else load();
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Linked Children</h1>
        <p className="text-sm text-gray-500 mt-1">Connect one or more student accounts to track their learning.</p>
      </div>

      <form onSubmit={linkChild} className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900">Link a Child Account</h2>
        <Notice notice={notice} />
        <div className="flex flex-col sm:flex-row gap-3">
          <input aria-label="Student's registered email"
            type="email"
            required
            value={studentEmail}
            onChange={(e) => setStudentEmail(e.target.value)}
            placeholder="Student's registered email"
            className="input-field py-2 text-sm flex-1"
          />
          <button type="submit" disabled={sending} className="btn-primary py-2.5 px-5 text-xs">
            <Plus className="w-4 h-4" /> {sending ? 'Sending...' : 'Send Request'}
          </button>
        </div>
      </form>

      {pending.length > 0 && (
        <div className="card p-5 space-y-2">
          <h2 className="font-display font-bold text-sm text-gray-900">Waiting for approval</h2>
          {pending.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 text-gray-700"><Clock className="w-3.5 h-3.5 text-amber-600" /> {p.email}</span>
              <button type="button" onClick={() => removeLink(p.id, 'this request')} className="font-semibold text-red-600 hover:underline">
                Cancel request
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        {children.map((c) => (
          <div key={c.id} className="card p-5 flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-900">{c.student.user.firstName} {c.student.user.lastName}</h3>
              <p className="text-xs text-gray-500">{c.student.user.email}</p>
              {c.student.stream && <p className="text-xs text-brand-700 mt-1">{c.student.stream}</p>}
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold mt-2">
                <CheckCircle2 className="w-3.5 h-3.5" /> Authorised Access
              </span>
              <button
                type="button"
                onClick={() => removeLink(c.id, c.student.user.firstName)}
                className="block mt-2 text-[11px] font-semibold text-red-600 hover:underline"
              >
                Unlink
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
