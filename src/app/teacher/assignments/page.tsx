'use client';

import { useEffect, useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import StudentAccessPanel from '@/components/exam/StudentAccessPanel';
import { formatDate, todayIST } from '@/lib/dates';

interface SubmissionItem {
  id: string;
  content: string | null;
  fileUrl: string | null;
  marks: number | null;
  feedback: string | null;
  status: string;
  user: { firstName: string; lastName: string; email: string };
}

interface AssignmentItem {
  id: string;
  title: string;
  subjectName: string | null;
  totalMarks: number | null;
  dueDate: string | null;
  submissions: SubmissionItem[];
  attachments: { url: string; name: string }[];
}

export default function TeacherAssignmentsPage() {
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [form, setForm] = useState({ title: '', subjectName: 'Physics', totalMarks: 20, dueDate: '', instructions: '', courseId: '' });
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  // Marks stay as typed text, so an untouched box is never saved as a grade.
  const [gradeMap, setGradeMap] = useState<Record<string, { marks: string; feedback: string }>>({});
  const [notice, setNotice] = useState<NoticeState>(null);
  const [saving, setSaving] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [managing, setManaging] = useState('');

  /** Uploads one at a time, since each request has its own size limit. Returns what failed. */
  const upload = async (assignmentId: string, chosen: File[]) => {
    const failed: string[] = [];
    for (const file of chosen) {
      const body = new FormData();
      body.set('assignmentId', assignmentId);
      body.set('file', file);
      const res = await fetch('/api/teacher/assignments/files', { method: 'POST', body }).catch(() => null);
      if (!res?.ok) failed.push(`${file.name}: ${(await res?.json().catch(() => null))?.error ?? 'upload failed'}`);
    }
    return failed;
  };

  const load = async () => {
    const res = await apiRequest<{ assignments: AssignmentItem[] }>('/api/teacher/assignments');
    if (res.ok) setAssignments(res.data.assignments || []);
    else setNotice({ type: 'error', message: res.error });
  };

  useEffect(() => {
    load();
    apiRequest<{ courses: { id: string; title: string }[] }>('/api/teacher/courses').then((res) => {
      if (res.ok) setCourses(res.data.courses || []);
    });
  }, []);

  const createAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const formElement = e.currentTarget as HTMLFormElement;
    const res = await apiRequest<{ assignment: { id: string } }>('/api/teacher/assignments', 'POST', {
      ...form,
      totalMarks: Number(form.totalMarks),
      courseId: form.courseId || null,
      // Due at the end of the chosen day in India, not at 5:30 that morning.
      dueDate: form.dueDate ? `${form.dueDate}T23:59:59+05:30` : null,
    });
    if (!res.ok) {
      setSaving(false);
      setNotice({ type: 'error', message: res.error });
      return;
    }
    const failed = await upload(res.data.assignment.id, files);
    setSaving(false);
    setNotice(failed.length ? { type: 'error', message: `Assignment published, but some files were not added. ${failed.join('; ')}` } : { type: 'success', message: 'Assignment published.' });
    setFiles([]);
    formElement.reset();
    setForm({ title: '', subjectName: 'Physics', totalMarks: 20, dueDate: '', instructions: '', courseId: '' });
    load();
  };

  const draftFor = (s: SubmissionItem) =>
    gradeMap[s.id] ?? { marks: s.marks === null ? '' : String(s.marks), feedback: s.feedback ?? '' };

  const gradeSubmission = async (s: SubmissionItem, max: number | null) => {
    const g = draftFor(s);
    const marks = Number(g.marks);
    if (g.marks.trim() === '' || !Number.isFinite(marks) || marks < 0 || (max !== null && marks > max)) {
      setNotice({ type: 'error', message: `Enter marks between 0 and ${max ?? 1000}.` });
      return;
    }
    const res = await apiRequest('/api/teacher/assignments', 'PATCH', { submissionId: s.id, marks, feedback: g.feedback });
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: `Grade saved for ${s.user.firstName}.` });
    load();
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Assignments &amp; Grading</h1>
        <p className="text-sm text-gray-500 mt-1">Publish assignments and evaluate student submissions.</p>
      </div>

      <Notice notice={notice} />

      <form onSubmit={createAssignment} className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900">Create Assignment</h2>
        <div className="grid sm:grid-cols-4 gap-3">
          <input aria-label="Assignment title" required minLength={3} maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Assignment title" className="input-field py-2 text-sm sm:col-span-2" />
          <input aria-label="Subject" value={form.subjectName} onChange={(e) => setForm({ ...form, subjectName: e.target.value })} placeholder="Subject" className="input-field py-2 text-sm" />
          <input type="number" aria-label="Total marks" min={1} max={1000} value={form.totalMarks} onChange={(e) => setForm({ ...form, totalMarks: Number(e.target.value) })} placeholder="Marks" className="input-field py-2 text-sm" />
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <textarea aria-label="Instructions" rows={2} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} placeholder="Instructions..." className="input-field py-2 text-sm sm:col-span-2" />
          <div className="space-y-2">
            <input type="date" aria-label="Due date" min={todayIST()} value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="input-field py-2 text-sm" />
            <select aria-label="Course" value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} className="input-field py-2 text-sm">
              <option value="">All students</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </div>
        </div>
        <label className="block text-xs font-semibold text-gray-600">
          Files for students (optional, any format, up to 3 MB each)
          <input type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} className="mt-1 block w-full text-sm font-normal" />
        </label>
        <button type="submit" disabled={saving} className="btn-primary text-xs px-4 py-2"><Plus className="w-4 h-4" /> Publish Assignment</button>
      </form>

      <div className="space-y-4">
        {assignments.length === 0 && <div className="card p-8 text-center text-sm text-gray-500">No assignments yet.</div>}
        {assignments.map((a) => (
          <div key={a.id} className="card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-gray-900">{a.title}</h3>
                <p className="text-xs text-gray-500">{a.subjectName} · {a.totalMarks} marks · {a.submissions.length} submissions{a.dueDate ? ` · due ${formatDate(a.dueDate)}` : ''}</p>
              </div>
              <button type="button" aria-expanded={managing === a.id} onClick={() => setManaging(managing === a.id ? '' : a.id)} className="btn-secondary text-xs px-3 py-1.5">
                {managing === a.id ? 'Close' : 'Who can write'}
              </button>
            </div>
            {managing === a.id && <StudentAccessPanel url={`/api/teacher/access?assignment=${a.id}`} title="Who can write this assignment" />}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {a.attachments.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline break-all">{f.name}</a>)}
              <label className="font-semibold text-gray-600">
                Add a file
                <input type="file" className="ml-2" onChange={async (e) => {
                  const input = e.target;
                  const chosen = Array.from(input.files ?? []);
                  if (!chosen.length) return;
                  const failed = await upload(a.id, chosen);
                  input.value = '';
                  setNotice(failed.length ? { type: 'error', message: failed.join('; ') } : { type: 'success', message: 'File added.' });
                  load();
                }} />
              </label>
            </div>
            {a.submissions.map((s) => (
              <div key={s.id} className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-2 text-xs">
                <div className="flex justify-between font-bold text-gray-900">
                  <span>{s.user.firstName} {s.user.lastName} ({s.user.email})</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {s.status} {s.marks !== null ? `(${s.marks}/${a.totalMarks})` : ''}
                  </span>
                </div>
                <p className="text-gray-700">{s.content}</p>
                {s.fileUrl && <a href={s.fileUrl} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">Attachment</a>}
                <div className="flex flex-wrap gap-2 pt-2">
                  <input
                    type="number"
                    min={0}
                    max={a.totalMarks ?? 100}
                    placeholder="Marks"
                    aria-label="Marks"
                    step="0.5"
                    value={draftFor(s).marks}
                    onChange={(e) => setGradeMap({ ...gradeMap, [s.id]: { ...draftFor(s), marks: e.target.value } })}
                    className="input-field max-w-[100px] py-1.5 text-xs"
                  />
                  <input aria-label="Feedback"
                    placeholder="Feedback..."
                    maxLength={2000}
                    value={draftFor(s).feedback}
                    onChange={(e) => setGradeMap({ ...gradeMap, [s.id]: { ...draftFor(s), feedback: e.target.value } })}
                    className="input-field flex-1 py-1.5 text-xs"
                  />
                  <button type="button" onClick={() => gradeSubmission(s, a.totalMarks)} className="btn-primary py-1.5 px-3 text-xs">Save Grade</button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
