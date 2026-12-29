'use client';

import { useCallback, useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import { formatDateTime } from '@/lib/dates';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface Sent { id: string; createdAt: string; newValue: { title: string; message: string; recipients: number } }
interface Data { courses: { id: string; title: string }[]; batches: { id: string; name: string }[]; sent: Sent[] }

const EMPTY = { group: 'all', includeParents: false, title: '', message: '' };

export default function AnnouncementsPage() {
  const [data, setData] = useState<Data>({ courses: [], batches: [], sent: [] });
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<Data>('/api/teacher/announcements');
    if (res.ok) setData(res.data);
    else setNotice({ type: 'error', message: res.error });
  }, []);

  useEffect(() => { load(); }, [load]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    setNotice(null);
    const res = await apiRequest<{ recipients: number }>('/api/teacher/announcements', 'POST', form);
    setSending(false);
    if (!res.ok) return setNotice({ type: 'error', message: res.error });
    setNotice({ type: 'success', message: `Sent to ${res.data.recipients} people.` });
    setForm(EMPTY);
    load();
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Announcements</h1>
        <p className="mt-1 text-sm text-gray-500">Send one notice to your students, and to their parents if you choose.</p>
      </div>

      <Notice notice={notice} />

      <form onSubmit={send} className="card space-y-3 p-4">
        <label className="block text-sm font-medium text-gray-700">To
          <select value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })} className="input-field mt-1">
            <option value="all">All my students</option>
            {data.courses.map((c) => <option key={c.id} value={`course:${c.id}`}>Course: {c.title}</option>)}
            {data.batches.map((b) => <option key={b.id} value={`batch:${b.id}`}>Batch: {b.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={form.includeParents} onChange={(e) => setForm({ ...form, includeParents: e.target.checked })} /> Also send to linked parents
        </label>
        <label className="block text-sm font-medium text-gray-700">Title
          <input required minLength={2} maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field mt-1" />
        </label>
        <label className="block text-sm font-medium text-gray-700">Message
          <textarea required minLength={2} maxLength={1000} rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="input-field mt-1" />
        </label>
        <button type="submit" disabled={sending} className="btn-primary px-4 py-2 text-sm"><Megaphone className="h-4 w-4" /> {sending ? 'Sending...' : 'Send announcement'}</button>
      </form>

      {data.sent.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display font-bold text-gray-900">Sent</h2>
          {data.sent.map((item) => (
            <div key={item.id} className="card p-4 text-sm">
              <p className="font-bold text-gray-900">{item.newValue.title}</p>
              <p className="text-xs text-gray-500">{formatDateTime(item.createdAt)} · {item.newValue.recipients} recipients</p>
              <p className="whitespace-pre-line text-gray-700">{item.newValue.message}</p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
