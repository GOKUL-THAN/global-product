'use client';

import { adminFetch } from '@/lib/adminFetch';
import { useEffect, useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';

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
  const [text, setText] = useState('');
  const [difficulty, setDifficulty] = useState('MEDIUM');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);
  const [explanation, setExplanation] = useState('');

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

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/question-bank', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        type: 'SINGLE_MCQ',
        difficulty,
        marks: 4,
        negativeMarks: 1,
        explanation,
        options: [optA, optB, optC, optD].map((t, i) => ({
          text: t,
          isCorrect: i === correctIdx,
          sortOrder: i,
        })),
      }),
    });
    if (res.ok) {
      setText('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setExplanation('');
      load();
    }
  };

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
        <p className="text-sm text-gray-500 mt-1">Create, review, and publish verified practice &amp; examination questions.</p>
      </div>

      <form onSubmit={create} className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900">Add Question</h2>
        <textarea required rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Question statement..." className="input-field py-2 text-sm" />
        <div className="grid sm:grid-cols-4 gap-2">
          <input required value={optA} onChange={(e) => setOptA(e.target.value)} placeholder="Option A" className="input-field py-2 text-xs" />
          <input required value={optB} onChange={(e) => setOptB(e.target.value)} placeholder="Option B" className="input-field py-2 text-xs" />
          <input required value={optC} onChange={(e) => setOptC(e.target.value)} placeholder="Option C" className="input-field py-2 text-xs" />
          <input required value={optD} onChange={(e) => setOptD(e.target.value)} placeholder="Option D" className="input-field py-2 text-xs" />
        </div>
        <div className="grid sm:grid-cols-3 gap-2">
          <select value={correctIdx} onChange={(e) => setCorrectIdx(Number(e.target.value))} className="input-field py-2 text-xs">
            <option value={0}>Correct: A</option>
            <option value={1}>Correct: B</option>
            <option value={2}>Correct: C</option>
            <option value={3}>Correct: D</option>
          </select>
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="input-field py-2 text-xs">
            <option value="EASY">EASY</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HARD">HARD</option>
            <option value="VERY_HARD">VERY HARD</option>
          </select>
          <input value={explanation} onChange={(e) => setExplanation(e.target.value)} placeholder="Explanation" className="input-field py-2 text-xs" />
        </div>
        <button type="submit" className="btn-primary text-xs px-4 py-2"><Plus className="w-3.5 h-3.5" /> Create Question</button>
      </form>

      <div className="card divide-y divide-gray-100">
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
