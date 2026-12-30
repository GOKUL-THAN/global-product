'use client';

import { adminFetch } from '@/lib/adminFetch';
import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import QuestionImport from '@/components/exam/QuestionImport';

interface QuestionRow {
  id: string;
  text: string;
  diagramUrl?: string | null;
  type: string;
  difficulty: string;
  marks: number;
  isPublished: boolean;
  isReviewed: boolean;
  subject: { name: string } | null;
}

export default function AdminQuestionBankPage() {
  const [questions, setQuestions] = useState<QuestionRow[]>([]);

  const load = async () => {
    const res = await fetch('/api/question-bank?limit=50');
    if (res.ok) {
      const data = await res.json();
      setQuestions(data.questions || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const togglePublish = async (q: QuestionRow) => {
    await adminFetch(`/api/admin/question-bank/${q.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPublished: !q.isPublished, isReviewed: true }),
    });
    load();
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Question Bank Management</h1>
        <p className="text-sm text-gray-500 mt-1">Upload question papers or files to extract, review, and publish verified examination questions.</p>
      </div>

      <QuestionImport onImported={load} />

      <div className="card divide-y divide-gray-100">
        {questions.length === 0 && <p className="p-6 text-center text-sm text-gray-500">No questions yet.</p>}
        {questions.map((q) => (
          <div key={q.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="max-w-2xl">
              <p className="font-medium text-gray-900 whitespace-pre-line">{q.text}</p>
              {q.diagramUrl && (
                <a href={q.diagramUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-700 hover:underline">View attachment</a>
              )}
              <p className="text-gray-400 mt-0.5">{q.subject?.name || 'General'} · {q.type} · {q.difficulty} · {q.marks} marks</p>
            </div>
            <button
              type="button"
              onClick={() => togglePublish(q)}
              className={`px-3 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 ${
                q.isPublished ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> {q.isPublished ? 'Published' : 'Approve & Publish'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
