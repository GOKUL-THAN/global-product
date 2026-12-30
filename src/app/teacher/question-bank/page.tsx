'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import QuestionImport from '@/components/exam/QuestionImport';
import StudentAccessPanel from '@/components/exam/StudentAccessPanel';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface QuestionItem {
  id: string;
  text: string;
  type: string;
  difficulty: string;
  marks: number;
  isPublished: boolean;
  subject: { name: string } | null;
  diagramUrl: string | null;
  canShare: boolean;
}

export default function TeacherQuestionBankPage() {
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [managing, setManaging] = useState(false);

  const load = async () => {
    const res = await apiRequest<{ questions: QuestionItem[] }>('/api/question-bank?limit=50');
    if (res.ok) setQuestions(res.data.questions || []);
    else setNotice({ type: 'error', message: res.error });
  };

  useEffect(() => {
    load();
  }, []);

  const share = async (q: QuestionItem) => {
    const res = await apiRequest('/api/question-bank', 'PATCH', { questionId: q.id, shared: !q.isPublished });
    if (!res.ok) setNotice({ type: 'error', message: res.error });
    else {
      setNotice({ type: 'success', message: q.isPublished ? 'Students can no longer see this question.' : 'Question shared with students.' });
      load();
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Faculty Question Bank</h1>
        <p className="text-sm text-gray-500 mt-1">Upload question papers or files to extract questions and answers for practice drills and mock exams.</p>
      </div>

      <Notice notice={notice} />

      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-gray-600">Students see your questions only after you share them.</p>
          <button type="button" aria-expanded={managing} onClick={() => setManaging(!managing)} className="btn-secondary text-xs px-3 py-1.5">
            {managing ? 'Close' : 'Who can write'}
          </button>
        </div>
        {managing && <StudentAccessPanel url="/api/teacher/access" title="Who can write your question bank" />}
      </div>

      <QuestionImport onImported={load} />

      <div className="card divide-y divide-gray-100">
        {questions.length === 0 && <p className="p-6 text-center text-sm text-gray-500">No questions yet.</p>}
        {questions.map((q) => (
          <div key={q.id} className="p-4 text-sm">
            <div className="flex justify-between text-xs text-gray-500 mb-1">
              <span>{q.subject?.name || 'General'} · {q.difficulty}</span>
              <span className="flex items-center gap-3">
                {q.isPublished ? 'Shared with students' : 'Draft'}
                {q.canShare && (
                  <button type="button" onClick={() => share(q)} className="font-semibold text-brand-700 hover:underline">
                    {q.isPublished ? 'Stop sharing' : 'Share'}
                  </button>
                )}
              </span>
            </div>
            <p className="text-gray-900 whitespace-pre-line">{q.text}</p>
            {q.diagramUrl && (
              <a href={q.diagramUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-700 hover:underline">View attachment</a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
