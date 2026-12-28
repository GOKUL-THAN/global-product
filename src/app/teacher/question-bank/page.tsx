'use client';

import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import PaperUpload from '@/components/exam/PaperUpload';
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
  const [text, setText] = useState('');
  const [difficulty, setDifficulty] = useState('MEDIUM');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);
  const [explanation, setExplanation] = useState('');
  const [notice, setNotice] = useState<NoticeState>(null);
  const [saving, setSaving] = useState(false);
  const [tests, setTests] = useState<{ id: string; title: string }[]>([]);
  const [testId, setTestId] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [shared, setShared] = useState(false);
  const [managing, setManaging] = useState(false);

  const load = async () => {
    const res = await apiRequest<{ questions: QuestionItem[] }>('/api/question-bank?limit=50');
    if (res.ok) setQuestions(res.data.questions || []);
    else setNotice({ type: 'error', message: res.error });
  };

  useEffect(() => {
    load();
    apiRequest<{ tests: { id: string; title: string }[] }>('/api/teacher/question-import').then((res) => {
      if (res.ok) setTests(res.data.tests);
    });
  }, []);

  const createQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const formElement = e.currentTarget as HTMLFormElement;
    const opts = [optA, optB, optC, optD].map((t, idx) => ({
      text: t,
      isCorrect: idx === correctIdx,
      sortOrder: idx,
    }));
    setSaving(true);
    setNotice(null);

    let diagramUrl: string | undefined;
    if (attachment) {
      const form = new FormData();
      form.set('file', attachment);
      const upload = await fetch('/api/teacher/question-files', { method: 'POST', body: form }).catch(() => null);
      const data = await upload?.json().catch(() => null);
      if (!upload?.ok) {
        setSaving(false);
        setNotice({ type: 'error', message: data?.error || 'The file could not be uploaded.' });
        return;
      }
      diagramUrl = data.url;
    }

    const res = await apiRequest('/api/question-bank', 'POST', {
      text,
      type: 'SINGLE_MCQ',
      difficulty,
      marks: 4,
      negativeMarks: 1,
      explanation,
      diagramUrl,
      testId: testId || undefined,
      shared,
      options: opts,
    });
    setSaving(false);
    if (!res.ok) setNotice({ type: 'error', message: res.error });
    else {
      setNotice({ type: 'success', message: testId ? 'Question added to the test.' : shared ? 'Question shared with students.' : 'Question saved as a draft.' });
      setText('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setExplanation('');
      setAttachment(null);
      formElement.reset();
      load();
    }
  };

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
        <p className="text-sm text-gray-500 mt-1">Author questions with solutions for practice drills and mock exams.</p>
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

      <form onSubmit={createQuestion} className="card p-6 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900">Create New MCQ Question</h2>
        <textarea aria-label="Question statement" required rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Question statement..." className="input-field py-2 text-sm" />
        <div className="grid sm:grid-cols-2 gap-3">
          <input aria-label="Option A" required value={optA} onChange={(e) => setOptA(e.target.value)} placeholder="Option A" className="input-field py-2 text-sm" />
          <input aria-label="Option B" required value={optB} onChange={(e) => setOptB(e.target.value)} placeholder="Option B" className="input-field py-2 text-sm" />
          <input aria-label="Option C" required value={optC} onChange={(e) => setOptC(e.target.value)} placeholder="Option C" className="input-field py-2 text-sm" />
          <input aria-label="Option D" required value={optD} onChange={(e) => setOptD(e.target.value)} placeholder="Option D" className="input-field py-2 text-sm" />
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <select aria-label="Correct option" value={correctIdx} onChange={(e) => setCorrectIdx(Number(e.target.value))} className="input-field py-2 text-sm">
            <option value={0}>Correct: Option A</option>
            <option value={1}>Correct: Option B</option>
            <option value={2}>Correct: Option C</option>
            <option value={3}>Correct: Option D</option>
          </select>
          <select aria-label="Difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="input-field py-2 text-sm">
            <option value="EASY">Easy</option>
            <option value="MEDIUM">Medium</option>
            <option value="HARD">Hard</option>
            <option value="VERY_HARD">Very Hard</option>
          </select>
          <input aria-label="Solution explanation" value={explanation} onChange={(e) => setExplanation(e.target.value)} placeholder="Solution explanation" className="input-field py-2 text-sm" />
        </div>
        <label className="block text-xs font-semibold text-gray-600">
          Attach a file to the question (optional, any format, up to 3 MB). Pictures, PDF, MP3 and MP4 show on screen; other files are downloaded, which in an exam counts as leaving it.
          <input type="file" onChange={(e) => setAttachment(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm font-normal" />
        </label>
        <select aria-label="Add to test" value={testId} onChange={(e) => setTestId(e.target.value)} className="input-field py-2 text-sm max-w-xs">
          <option value="">Question bank only</option>
          {tests.map((t) => <option key={t.id} value={t.id}>Add to test: {t.title}</option>)}
        </select>
        {!testId && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
            Share with students
          </label>
        )}
        <button type="submit" disabled={saving} className="btn-primary text-xs px-4 py-2"><Plus className="w-4 h-4" /> Save Question</button>
      </form>

      <QuestionImport onImported={load} />

      <PaperUpload />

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
