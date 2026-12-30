'use client';

import Link from 'next/link';
import { adminFetch } from '@/lib/adminFetch';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';

interface TestItem {
  id: string;
  title: string;
  testType: string;
  durationMinutes: number;
  isPublished: boolean;
  _count: { questions: number; attempts: number };
}

interface QuestionItem {
  id: string;
  text: string;
  difficulty: string;
}

export default function AdminTestsPage() {
  const [tests, setTests] = useState<TestItem[]>([]);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [title, setTitle] = useState('');
  const [testType, setTestType] = useState('MOCK_TEST');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [negMarking, setNegMarking] = useState(true);
  const [allocTestId, setAllocTestId] = useState('');
  const [allocQuestionId, setAllocQuestionId] = useState('');

  const load = async () => {
    const [tRes, qRes] = await Promise.all([
      fetch('/api/tests?limit=50'),
      fetch('/api/question-bank?limit=50'),
    ]);
    if (tRes.ok) {
      const td = await tRes.json();
      setTests(td.tests || []);
    }
    if (qRes.ok) {
      const qd = await qRes.json();
      setQuestions(qd.questions || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/tests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        testType,
        durationMinutes: Number(durationMinutes),
        negativeMarking: negMarking,
      }),
    });
    if (res.ok) {
      setTitle('');
      load();
    }
  };

  const addQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/tests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ADD_QUESTION_TO_TEST', testId: allocTestId, questionId: allocQuestionId }),
    });
    if (res.ok) load();
  };

  const togglePublish = async (t: TestItem) => {
    await adminFetch('/api/admin/tests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'PUBLISH_TEST', testId: t.id, isPublished: !t.isPublished }),
    });
    load();
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Tests &amp; Examination Engine Config</h1>
        <p className="text-sm text-gray-500 mt-1">Create tests, configure negative marking, allocate questions, and publish.</p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={createTest} className="card p-5 space-y-3">
          <h2 className="font-display font-bold text-sm text-gray-900">Create Test</h2>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Test title" className="input-field py-2 text-sm" />
          <div className="grid grid-cols-3 gap-2">
            <select value={testType} onChange={(e) => setTestType(e.target.value)} className="input-field py-2 text-xs">
              <option value="CHAPTER_TEST">CHAPTER TEST</option>
              <option value="SUBJECT_TEST">SUBJECT TEST</option>
              <option value="MOCK_TEST">MOCK TEST</option>
              <option value="DIAGNOSTIC">DIAGNOSTIC</option>
            </select>
            <input type="number" min={5} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} className="input-field py-2 text-xs" />
            <label className="flex items-center gap-1.5 text-xs px-2 border border-gray-200 rounded-xl">
              <input type="checkbox" checked={negMarking} onChange={(e) => setNegMarking(e.target.checked)} />
              Neg. Marks
            </label>
          </div>
          <button type="submit" className="btn-primary text-xs px-4 py-2"><Plus className="w-3.5 h-3.5" /> Create Test</button>
        </form>

        <form onSubmit={addQuestion} className="card p-5 space-y-3">
          <h2 className="font-display font-bold text-sm text-gray-900">Allocate Question to Test</h2>
          <select required value={allocTestId} onChange={(e) => setAllocTestId(e.target.value)} className="input-field py-2 text-xs">
            <option value="">Select Test...</option>
            {tests.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
          <select required value={allocQuestionId} onChange={(e) => setAllocQuestionId(e.target.value)} className="input-field py-2 text-xs">
            <option value="">Select Question...</option>
            {questions.map((q) => <option key={q.id} value={q.id}>[{q.difficulty}] {q.text.slice(0, 80)}</option>)}
          </select>
          <button type="submit" className="btn-secondary text-xs px-4 py-2">Add Question</button>
        </form>
      </div>

      <div className="card divide-y divide-gray-100">
        {tests.map((t) => (
          <div key={t.id} className="p-4 flex items-center justify-between text-xs">
            <div>
              <p className="font-bold text-sm text-gray-900">{t.title}</p>
              <p className="text-gray-500">{t.testType} · {t.durationMinutes} min · {t._count.questions} questions · {t._count.attempts} attempts</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
            <Link href={`/tests/${t.id}`} className="btn-secondary px-3 py-1.5">Edit &amp; assign</Link>
            <Link href={`/tests/${t.id}/report`} className="btn-secondary px-3 py-1.5">Results</Link>
            <button
              type="button"
              onClick={() => togglePublish(t)}
              className={`px-3 py-1.5 rounded-full font-semibold ${
                t.isPublished ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-700'
              }`}
            >
              {t.isPublished ? 'Published' : 'Publish Test'}
            </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
