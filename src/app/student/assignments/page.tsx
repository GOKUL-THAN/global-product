'use client';

import { useEffect, useState } from 'react';
import { ClipboardList, CheckCircle2, Loader2 } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import { formatDate } from '@/lib/dates';

interface AssignmentItem {
  id: string;
  title: string;
  instructions: string | null;
  subjectName: string | null;
  totalMarks: number | null;
  dueDate: string | null;
  allowLate: boolean;
  teacher: { user: { firstName: string; lastName: string } };
  submissions: { id: string; content: string | null; fileUrl: string | null; marks: number | null; feedback: string | null; status: string }[];
}

export default function StudentAssignmentsPage() {
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  const load = async () => {
    const res = await apiRequest<{ assignments: AssignmentItem[] }>('/api/student/assignments');
    if (res.ok) setAssignments(res.data.assignments || []);
    else setNotice({ type: 'error', message: res.error });
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e: React.FormEvent, assignmentId: string) => {
    e.preventDefault();
    setSubmitting(true);
    setNotice(null);
    const res = await apiRequest('/api/student/assignments', 'POST', { assignmentId, content, fileUrl });
    setSubmitting(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: 'Your work has been submitted.' });
    setActiveId(null);
    setContent('');
    setFileUrl('');
    load();
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Assignments</h1>
        <p className="text-sm text-gray-500 mt-1">View homework tasks, submit your answers, and check teacher feedback.</p>
      </div>

      <Notice notice={notice} />

      {loading ? (
        <div className="card p-10 text-center"><Loader2 className="w-6 h-6 animate-spin text-brand-600 mx-auto" /></div>
      ) : assignments.length === 0 ? (
        <div className="card p-10 text-center text-gray-500">
          <ClipboardList className="w-10 h-10 text-brand-600 mx-auto mb-3" />
          No assignments published yet.
        </div>
      ) : (
        <div className="space-y-4">
          {assignments.map((a) => {
            const sub = a.submissions[0];
            const overdue = Boolean(a.dueDate && new Date(a.dueDate) < new Date());
            const closed = overdue && !a.allowLate;
            const toggleForm = () => {
              const open = activeId !== a.id;
              setActiveId(open ? a.id : null);
              setContent(open ? sub?.content ?? '' : '');
              setFileUrl(open ? sub?.fileUrl ?? '' : '');
            };
            return (
              <div key={a.id} className="card p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="badge-primary text-[11px]">{a.subjectName || 'Assignment'}</span>
                    <h2 className="font-display font-bold text-lg text-gray-900 mt-1">{a.title}</h2>
                    <p className="text-xs text-gray-500">
                      Faculty: {a.teacher.user.firstName} {a.teacher.user.lastName} · Max Marks: {a.totalMarks ?? 20}
                      {a.dueDate ? ` · Due: ${formatDate(a.dueDate)}${overdue ? ' (past due)' : ''}` : ''}
                    </p>
                  </div>
                  {sub ? (
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {sub.status}
                        {sub.marks !== null ? ` (${sub.marks}/${a.totalMarks ?? 20})` : ''}
                      </span>
                      {sub.status !== 'GRADED' && !closed && (
                        <button type="button" onClick={toggleForm} className="text-xs font-semibold text-brand-700 hover:underline">
                          Edit submission
                        </button>
                      )}
                    </div>
                  ) : closed ? (
                    <span className="text-xs font-semibold text-red-600">Submission closed</span>
                  ) : (
                    <button type="button" onClick={toggleForm} className="btn-primary text-xs px-4 py-2">
                      Submit Work
                    </button>
                  )}
                </div>

                {a.instructions && <p className="text-sm text-gray-600 whitespace-pre-line">{a.instructions}</p>}

                {sub?.feedback && (
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-100 text-xs text-blue-900">
                    <strong>Teacher Feedback:</strong> {sub.feedback}
                  </div>
                )}

                {activeId === a.id && (
                  <form onSubmit={(e) => handleSubmit(e, a.id)} className="space-y-3 pt-3 border-t border-gray-100">
                    <textarea
                      required
                      rows={4}
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="Write your solution or summary..."
                      className="input-field text-sm"
                    />
                    <input
                      type="url"
                      value={fileUrl}
                      onChange={(e) => setFileUrl(e.target.value)}
                      placeholder="Optional link to PDF / Google Drive / notebook scan"
                      className="input-field text-sm"
                    />
                    <button type="submit" disabled={submitting} className="btn-primary text-xs px-5 py-2.5">
                      {submitting ? 'Submitting...' : 'Submit Assignment'}
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
