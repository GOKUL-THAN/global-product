'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface Access {
  students: { id: string; name: string; email: string }[];
  blockedIds: string[];
  accessCode: string;
  showAnswers: boolean;
  isPublished: boolean;
  questions: number;
}

export default function TestAccessPanel({ testId, onSaved }: { testId: string; onSaved: () => void }) {
  const [access, setAccess] = useState<Access | null>(null);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<NoticeState>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest<Access>(`/api/teacher/tests/${testId}/access`).then((res) => {
      if (res.ok) setAccess(res.data);
      else setNotice({ type: 'error', message: res.error });
    });
  }, [testId]);

  if (!access) return notice ? <Notice notice={notice} /> : <p className="text-xs text-gray-500">Loading…</p>;

  const blocked = new Set(access.blockedIds);
  const change = (patch: Partial<Access>) => setAccess({ ...access, ...patch });
  const shown = access.students.filter((s) => `${s.name} ${s.email}`.toLowerCase().includes(search.trim().toLowerCase()));
  const allowedCount = access.students.filter((s) => !blocked.has(s.id)).length;

  const save = async () => {
    setSaving(true);
    setNotice(null);
    const { blockedIds, accessCode, showAnswers, isPublished } = access;
    const res = await apiRequest(`/api/teacher/tests/${testId}/access`, 'PUT', { blockedIds, accessCode, showAnswers, isPublished });
    setSaving(false);
    if (!res.ok) setNotice({ type: 'error', message: res.error });
    else {
      setNotice({ type: 'success', message: 'Saved.' });
      onSaved();
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-gray-100 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-900">
          Who can write this exam ({allowedCount} of {access.students.length})
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => change({ blockedIds: [] })} className="btn-secondary text-xs px-3 py-1.5">Allow all</button>
          <button type="button" onClick={() => change({ blockedIds: access.students.map((s) => s.id) })} className="btn-secondary text-xs px-3 py-1.5">Allow none</button>
        </div>
      </div>

      <input aria-label="Search students" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email" className="input-field py-2 text-sm" />
      <ul className="max-h-64 overflow-y-auto divide-y divide-gray-100 rounded-xl border border-gray-100 bg-white">
        {shown.length === 0 && <li className="p-3 text-xs text-gray-500">No students found.</li>}
        {shown.map((s) => (
          <li key={s.id}>
            <label className="flex items-center gap-3 p-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={!blocked.has(s.id)}
                onChange={(e) => change({ blockedIds: e.target.checked ? access.blockedIds.filter((id) => id !== s.id) : [...access.blockedIds, s.id] })}
              />
              <span className="font-medium text-gray-900">{s.name}</span>
              <span className="text-xs text-gray-500 break-all">{s.email}</span>
              <span className={`ml-auto text-xs font-semibold ${blocked.has(s.id) ? 'text-red-700' : 'text-emerald-700'}`}>
                {blocked.has(s.id) ? 'Not allowed' : 'Allowed'}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-xs text-gray-500">Students who join later are allowed unless you untick them.</p>

      <label className="block text-xs font-semibold text-gray-600">
        Exam code (optional). Tell it to students in the room; they need it to start.
        <input value={access.accessCode} maxLength={20} onChange={(e) => change({ accessCode: e.target.value.replace(/[^A-Za-z0-9]/g, '') })} className="input-field py-2 text-sm mt-1 max-w-xs" autoComplete="off" />
      </label>
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={access.showAnswers} onChange={(e) => change({ showAnswers: e.target.checked })} />
        Show correct answers to students after they submit
      </label>
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" checked={access.isPublished} disabled={!access.questions} onChange={(e) => change({ isPublished: e.target.checked })} />
        Published: allowed students can see it{access.questions ? '' : ' (add questions first)'}
      </label>

      <Notice notice={notice} />
      <button type="button" disabled={saving} onClick={save} className="btn-primary text-xs px-4 py-2">Save</button>
    </div>
  );
}
