'use client';

import { useEffect, useState } from 'react';
import { Video, Plus } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import { formatDateTime } from '@/lib/dates';

interface LiveItem {
  id: string;
  title: string;
  provider: string | null;
  meetingUrl: string | null;
  recordingUrl: string | null;
  startTime: string;
  endTime: string;
  status: string;
}

export default function TeacherClassesPage() {
  const [sessions, setSessions] = useState<LiveItem[]>([]);
  const [form, setForm] = useState({ title: '', provider: 'Google Meet', meetingUrl: '', startTime: '', endTime: '' });
  const [notice, setNotice] = useState<NoticeState>(null);
  const [saving, setSaving] = useState(false);
  const [recordings, setRecordings] = useState<Record<string, string>>({});

  const load = async () => {
    const res = await apiRequest<{ sessions: LiveItem[] }>('/api/teacher/live-sessions');
    if (res.ok) setSessions(res.data.sessions || []);
    else setNotice({ type: 'error', message: res.error });
  };

  useEffect(() => {
    load();
  }, []);

  const createSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (new Date(form.endTime) <= new Date(form.startTime)) {
      setNotice({ type: 'error', message: 'End time must be after the start time.' });
      return;
    }
    setSaving(true);
    // Sent with the time zone, otherwise the server reads the clock time as UTC.
    const res = await apiRequest('/api/teacher/live-sessions', 'POST', {
      ...form,
      startTime: new Date(form.startTime).toISOString(),
      endTime: new Date(form.endTime).toISOString(),
    });
    setSaving(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: 'Class scheduled.' });
    setForm({ title: '', provider: 'Google Meet', meetingUrl: '', startTime: '', endTime: '' });
    load();
  };

  const update = async (body: { id: string; status?: string; recordingUrl?: string }) => {
    setNotice(null);
    const res = await apiRequest('/api/teacher/live-sessions', 'PATCH', body);
    if (!res.ok) setNotice({ type: 'error', message: res.error });
    else {
      if (body.recordingUrl !== undefined) setNotice({ type: 'success', message: 'Recording link saved.' });
      load();
    }
  };

  const markStatus = (id: string, status: string) => update({ id, status });

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Live Classes &amp; Recordings</h1>
        <p className="text-sm text-gray-500 mt-1">Schedule online sessions and manage recording links.</p>
      </div>

      <Notice notice={notice} />

      <form onSubmit={createSession} className="card p-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
        <input aria-label="Session title" required minLength={3} maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Session title" className="input-field py-2 text-sm" />
        <input aria-label="Meeting URL (Meet/Zoom)" type="url" value={form.meetingUrl} onChange={(e) => setForm({ ...form, meetingUrl: e.target.value })} placeholder="Meeting URL (Meet/Zoom)" className="input-field py-2 text-sm" />
        <input type="datetime-local" aria-label="Start time" required value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="input-field py-2 text-sm" />
        <input type="datetime-local" aria-label="End time" required min={form.startTime} value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="input-field py-2 text-sm" />
        <select aria-label="Meeting provider" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} className="input-field py-2 text-sm">
          <option>Google Meet</option>
          <option>Zoom</option>
          <option>GMA Live Room</option>
        </select>
        <button type="submit" disabled={saving} className="btn-primary py-2.5 text-xs"><Plus className="w-4 h-4" /> Schedule Class</button>
      </form>

      <div className="space-y-3">
        {sessions.length === 0 ? (
          <div className="card p-10 text-center text-gray-500">
            <Video className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
            No live sessions scheduled yet.
          </div>
        ) : (
          sessions.map((s) => (
            <div key={s.id} className="card p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-semibold text-gray-900 text-sm">{s.title}</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {formatDateTime(s.startTime)} · {s.provider} · {s.status}
                </p>
                {s.meetingUrl && (
                  <a href={s.meetingUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-brand-700 hover:underline">
                    Meeting Link →
                  </a>
                )}
                {s.status === 'COMPLETED' && (
                  <div className="flex gap-2 mt-2">
                    <input
                      type="url"
                      aria-label="Recording link"
                      value={recordings[s.id] ?? s.recordingUrl ?? ''}
                      onChange={(e) => setRecordings((prev) => ({ ...prev, [s.id]: e.target.value }))}
                      placeholder="Recording link"
                      className="input-field py-1.5 text-xs"
                    />
                    <button type="button" onClick={() => update({ id: s.id, recordingUrl: recordings[s.id] ?? s.recordingUrl ?? '' })} className="btn-secondary text-xs px-3 py-1.5">
                      Save
                    </button>
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                {s.status === 'SCHEDULED' && (
                  <button type="button" onClick={() => markStatus(s.id, 'LIVE')} className="btn-primary text-xs px-3 py-1.5">Go Live</button>
                )}
                {s.status !== 'COMPLETED' && s.status !== 'CANCELLED' && (
                  <>
                    <button type="button" onClick={() => markStatus(s.id, 'COMPLETED')} className="btn-secondary text-xs px-3 py-1.5">Mark Completed</button>
                    <button
                      type="button"
                      onClick={() => window.confirm('Cancel this class?') && markStatus(s.id, 'CANCELLED')}
                      className="text-xs font-semibold text-red-600 hover:underline"
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
