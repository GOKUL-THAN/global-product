'use client';

import { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import { formatDate, todayIST } from '@/lib/dates';

interface StudentRow {
  id: string;
  user: { firstName: string; lastName: string; email: string };
  batchStudents: { batchId: string }[];
}

interface BatchItem {
  id: string;
  name: string;
  code: string;
  mode: string;
}

interface RecentRec {
  id: string;
  date: string;
  sessionName: string | null;
  mode: string;
  status: string;
  student: { user: { firstName: string; lastName: string } };
  batch: { name: string } | null;
}

export default function TeacherAttendancePage() {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [recent, setRecent] = useState<RecentRec[]>([]);
  const [date, setDate] = useState(todayIST);
  const [sessionName, setSessionName] = useState('Evening Batch');
  const [batchId, setBatchId] = useState('');
  const [mode, setMode] = useState<'OFFLINE' | 'ONLINE'>('OFFLINE');
  const [statuses, setStatuses] = useState<Record<string, 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'>>({});
  const [notice, setNotice] = useState<NoticeState>(null);
  const [saving, setSaving] = useState(false);

  // Picking a batch limits the register to its students, so nobody else is marked by accident.
  const roster = batchId ? students.filter((s) => s.batchStudents.some((b) => b.batchId === batchId)) : students;

  const load = async () => {
    const res = await apiRequest<{ students: StudentRow[]; batches: BatchItem[]; recentRecords: RecentRec[] }>('/api/teacher/attendance');
    if (res.ok) {
      setStudents(res.data.students || []);
      setBatches(res.data.batches || []);
      setRecent(res.data.recentRecords || []);
    } else setNotice({ type: 'error', message: res.error });
  };

  useEffect(() => {
    load();
  }, []);

  const submitAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const records = roster.map((s) => ({
      studentId: s.id,
      status: statuses[s.id] || 'PRESENT',
    }));
    if (records.length === 0) return;

    setSaving(true);
    const res = await apiRequest('/api/teacher/attendance', 'POST', { date, sessionName, batchId: batchId || null, mode, records });
    setSaving(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: `Attendance saved for ${records.length} student(s). Parents of absent students have been alerted.` });
    load();
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Attendance Marking</h1>
        <p className="text-sm text-gray-500 mt-1">Record online and offline classroom attendance without mixing batch modes.</p>
      </div>

      <form onSubmit={submitAttendance} className="card p-6 space-y-4">
        <div className="grid sm:grid-cols-4 gap-3">
          <input type="date" aria-label="Date" required max={todayIST()} value={date} onChange={(e) => setDate(e.target.value)} className="input-field py-2 text-sm" />
          <input aria-label="Session name" required value={sessionName} onChange={(e) => setSessionName(e.target.value)} placeholder="Session name" className="input-field py-2 text-sm" />
          <select aria-label="Batch" value={batchId} onChange={(e) => setBatchId(e.target.value)} className="input-field py-2 text-sm">
            <option value="">All Students / General</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.mode})</option>)}
          </select>
          <select aria-label="Class mode" value={mode} onChange={(e) => setMode(e.target.value as 'OFFLINE' | 'ONLINE')} className="input-field py-2 text-sm">
            <option value="OFFLINE">Offline Classroom</option>
            <option value="ONLINE">Online Live Session</option>
          </select>
        </div>

        <Notice notice={notice} />

        <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden">
          {roster.length === 0 && <p className="p-4 text-xs text-gray-500">No students to mark. Students appear here once they are enrolled in your courses or placed in your batches.</p>}
          {roster.map((s) => (
            <div key={s.id} className="p-3 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div>
                <p className="font-medium text-sm text-gray-900">{s.user.firstName} {s.user.lastName}</p>
                <p className="text-xs text-gray-400">{s.user.email}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatuses((prev) => ({ ...prev, [s.id]: st }))}
                    aria-pressed={(statuses[s.id] || 'PRESENT') === st}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border ${
                      (statuses[s.id] || 'PRESENT') === st
                        ? st === 'PRESENT'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : st === 'ABSENT'
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-amber-500 text-white border-amber-500'
                        : 'bg-white text-gray-600 border-gray-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <button type="submit" disabled={saving || roster.length === 0} className="btn-primary px-6 py-2.5 text-sm disabled:opacity-40">
          {saving ? 'Saving...' : 'Save Attendance'}
        </button>
      </form>

      <div className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-emerald-600" /> Recent Attendance Logs
        </h2>
        <div className="divide-y divide-gray-100 text-xs">
          {recent.slice(0, 15).map((r) => (
            <div key={r.id} className="py-2 flex justify-between items-center">
              <span>{r.student.user.firstName} {r.student.user.lastName} · {r.sessionName} ({r.mode})</span>
              <span className="font-bold">{r.status} · {formatDate(r.date)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
