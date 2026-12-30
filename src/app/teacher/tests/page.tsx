'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import TestAccessPanel from '@/components/exam/TestAccessPanel';
import QuestionImport from '@/components/exam/QuestionImport';
import IntegrityReport from '@/components/exam/IntegrityReport';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface TestItem {
  id: string;
  title: string;
  testType: string;
  durationMinutes: number;
  totalMarks: number;
  isPublished: boolean;
  _count: { questions: number; attempts: number };
}

export default function TeacherTestsPage() {
  const [tests, setTests] = useState<TestItem[]>([]);
  const [title, setTitle] = useState('');
  const [testType, setTestType] = useState('CHAPTER_TEST');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [saving, setSaving] = useState(false);
  const [managing, setManaging] = useState('');

  const load = async () => {
    const res = await apiRequest<{ tests: TestItem[] }>('/api/tests?limit=50');
    if (res.ok) setTests(res.data.tests || []);
    else setNotice({ type: 'error', message: res.error });
  };

  useEffect(() => {
    load();
  }, []);

  const createTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const res = await apiRequest('/api/tests', 'POST', { title, testType, durationMinutes: Number(durationMinutes), maxAttempts: 1 });
    setSaving(false);
    if (!res.ok) setNotice({ type: 'error', message: res.error });
    else {
      setNotice({ type: 'success', message: 'Draft created. Add questions from Question Bank, then choose students and publish.' });
      setTitle('');
      load();
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Tests &amp; Assessments</h1>
        <p className="text-sm text-gray-500 mt-1">Create chapter tests, subject tests, and mock exams.</p>
      </div>

      <Notice notice={notice} />

      <form onSubmit={createTest} className="card p-5 grid sm:grid-cols-4 gap-3 items-end">
        <input aria-label="Test title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Test title" className="input-field py-2 text-sm sm:col-span-2" />
        <select aria-label="Test type" value={testType} onChange={(e) => setTestType(e.target.value)} className="input-field py-2 text-sm">
          <option value="CHAPTER_TEST">Chapter Test</option>
          <option value="SUBJECT_TEST">Subject Test</option>
          <option value="MOCK_TEST">Mock Test</option>
          <option value="DIAGNOSTIC">Diagnostic</option>
        </select>
        <div className="flex gap-2">
          <input type="number" aria-label="Duration in minutes" required min={5} max={360} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} className="input-field py-2 text-sm !w-20 !px-2 shrink-0" />
          <button type="submit" disabled={saving} className="btn-primary py-2 px-4 text-xs"><Plus className="w-4 h-4" /> Create</button>
        </div>
      </form>

      <QuestionImport key={tests.length} onImported={load} />

      <div className="card divide-y divide-gray-100">
        {tests.length === 0 && <p className="p-6 text-center text-sm text-gray-500">No tests yet.</p>}
        {tests.map((t) => (
          <div key={t.id} className="p-4 space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-gray-900">{t.title}</p>
              <p className="text-xs text-gray-500">{t.testType.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())} · {t.durationMinutes} min · {t._count.questions} {t._count.questions === 1 ? 'question' : 'questions'} · {t._count.attempts} {t._count.attempts === 1 ? 'attempt' : 'attempts'}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${t.isPublished ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
                {t.isPublished ? 'Published' : 'Draft'}
              </span>
              <Link href={`/teacher/tests/${t.id}`} className="btn-primary text-xs px-3 py-1.5">Edit &amp; settings</Link>
              <Link href={`/teacher/tests/${t.id}/report`} className="btn-secondary text-xs px-3 py-1.5">Results</Link>
              <button type="button" aria-expanded={managing === t.id} onClick={() => setManaging(managing === t.id ? '' : t.id)} className="btn-secondary text-xs px-3 py-1.5">
                {managing === t.id ? 'Close' : 'Students & publish'}
              </button>
            </div>
            </div>
            {managing === t.id && <TestAccessPanel testId={t.id} onSaved={load} />}
          </div>
        ))}
      </div>

      <IntegrityReport />
    </div>
  );
}
