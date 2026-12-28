'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface Access {
  students: { id: string; name: string; email: string }[];
  blockedIds: string[];
}

/** Ticked students may write; unticked ones may not. */
export default function StudentAccessPanel({ url, title }: { url: string; title: string }) {
  const [access, setAccess] = useState<Access | null>(null);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<NoticeState>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest<Access>(url).then((res) => {
      if (res.ok) setAccess(res.data);
      else setNotice({ type: 'error', message: res.error });
    });
  }, [url]);

  if (!access) return notice ? <Notice notice={notice} /> : <p className="text-xs text-gray-500">Loading…</p>;

  const blocked = new Set(access.blockedIds);
  const change = (blockedIds: string[]) => setAccess({ ...access, blockedIds });
  const shown = access.students.filter((s) => `${s.name} ${s.email}`.toLowerCase().includes(search.trim().toLowerCase()));
  const allowed = access.students.filter((s) => !blocked.has(s.id)).length;

  const save = async () => {
    setSaving(true);
    setNotice(null);
    const res = await apiRequest(url, 'PUT', { blockedIds: access.blockedIds });
    setSaving(false);
    setNotice(res.ok ? { type: 'success', message: 'Saved.' } : { type: 'error', message: res.error });
  };

  return (
    <div className="space-y-3 rounded-xl border border-gray-100 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-900">{title} ({allowed} of {access.students.length})</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => change([])} className="btn-secondary text-xs px-3 py-1.5">Allow all</button>
          <button type="button" onClick={() => change(access.students.map((s) => s.id))} className="btn-secondary text-xs px-3 py-1.5">Allow none</button>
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
                onChange={(e) => change(e.target.checked ? access.blockedIds.filter((id) => id !== s.id) : [...access.blockedIds, s.id])}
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
      <Notice notice={notice} />
      <button type="button" disabled={saving} onClick={save} className="btn-primary text-xs px-4 py-2">Save</button>
    </div>
  );
}
