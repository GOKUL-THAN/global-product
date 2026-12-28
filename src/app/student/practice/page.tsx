'use client';

import { useEffect, useState } from 'react';
import { Zap, Bookmark, AlertTriangle, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import QuestionAttachment from '@/components/exam/QuestionAttachment';

interface PracticeQ {
  id: string;
  text: string;
  type: string;
  difficulty: string;
  marks: number;
  diagramUrl: string | null;
  subject: { name: string; slug: string } | null;
  chapter: { name: string } | null;
  options: { id: string; text: string; sortOrder: number }[];
}

interface ErrorItem {
  id: string;
  resolved: boolean;
  question: {
    id: string;
    text: string;
    difficulty: string;
    explanation: string | null;
    subject: { name: string } | null;
    chapter: { name: string } | null;
    options: { id: string; text: string; isCorrect: boolean }[];
  };
}

export default function StudentPracticePage() {
  const [tab, setTab] = useState<'DRILL' | 'ERRORS'>('DRILL');
  const [subject, setSubject] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [questions, setQuestions] = useState<PracticeQ[]>([]);
  const [idx, setIdx] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [textAns, setTextAns] = useState('');
  const [feedback, setFeedback] = useState<{
    isCorrect: boolean;
    correctOptionIds: string[];
    explanation: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [errors, setErrors] = useState<ErrorItem[]>([]);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);

  const loadQuestions = async () => {
    setLoading(true);
    setFeedback(null);
    setSelectedIds([]);
    setTextAns('');
    setIdx(0);
    setNotice(null);
    const qs = new URLSearchParams();
    if (subject) qs.set('subject', subject);
    if (difficulty) qs.set('difficulty', difficulty);
    const res = await apiRequest<{ questions: PracticeQ[] }>(`/api/student/practice?${qs.toString()}`);
    if (res.ok) setQuestions(res.data.questions || []);
    else setNotice({ type: 'error', message: res.error });
    setLoading(false);
  };

  const loadErrors = async () => {
    const res = await apiRequest<{ errorEntries: ErrorItem[]; bookmarks: { entityType: string; entityId: string }[] }>('/api/student/bookmarks');
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setErrors(res.data.errorEntries || []);
    setBookmarkedIds((res.data.bookmarks || []).filter((b) => b.entityType === 'QUESTION').map((b) => b.entityId));
  };

  useEffect(() => {
    loadQuestions();
    loadErrors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = questions[idx];

  const goTo = (next: number) => {
    setIdx(next);
    setFeedback(null);
    setSelectedIds([]);
    setTextAns('');
  };

  const pickOption = (id: string) => {
    if (current?.type !== 'MULTI_MCQ') setSelectedIds([id]);
    else setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCheck = async () => {
    if (!current) return;
    setChecking(true);
    setNotice(null);
    const res = await apiRequest('/api/student/practice', 'POST', {
      questionId: current.id,
      selectedOptionIds: selectedIds,
      textAnswer: textAns,
    });
    if (res.ok) {
      setFeedback(res.data);
      if (!res.data.isCorrect) loadErrors();
    } else setNotice({ type: 'error', message: res.error });
    setChecking(false);
  };

  const handleBookmark = async (questionId: string) => {
    const res = await apiRequest('/api/student/bookmarks', 'POST', { entityType: 'QUESTION', entityId: questionId });
    if (res.ok) setBookmarkedIds((prev) => [...prev, questionId]);
    else setNotice({ type: 'error', message: res.error });
  };

  const resolveError = async (errorId: string, resolved: boolean) => {
    const res = await apiRequest('/api/student/bookmarks', 'POST', { action: 'RESOLVE_ERROR', errorId, resolved });
    if (res.ok) loadErrors();
    else setNotice({ type: 'error', message: res.error });
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-gray-900">Question Bank</h1>
          <p className="text-sm text-gray-500 mt-1">Daily chapter drills, instant solutions, and your Error Notebook.</p>
        </div>
        <div className="inline-flex rounded-xl bg-white border border-gray-200 p-1">
          <button
            type="button"
            onClick={() => setTab('DRILL')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold ${tab === 'DRILL' ? 'bg-brand-600 text-white' : 'text-gray-600'}`}
          >
            <Zap className="w-3.5 h-3.5 inline mr-1" /> Practice Drill
          </button>
          <button
            type="button"
            onClick={() => setTab('ERRORS')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold ${tab === 'ERRORS' ? 'bg-brand-600 text-white' : 'text-gray-600'}`}
          >
            <AlertTriangle className="w-3.5 h-3.5 inline mr-1" /> Error Notebook ({errors.filter((e) => !e.resolved).length})
          </button>
        </div>
      </div>

      <Notice notice={notice} />

      {tab === 'DRILL' ? (
        <>
          <div className="card p-4 flex flex-wrap items-center gap-3">
            <select aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} className="input-field max-w-[200px] py-2 text-sm">
              <option value="">All Subjects</option>
              <option value="physics">Physics</option>
              <option value="chemistry">Chemistry</option>
              <option value="mathematics">Mathematics</option>
              <option value="biology">Biology</option>
              <option value="english">English</option>
            </select>
            <select aria-label="Difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="input-field max-w-[180px] py-2 text-sm">
              <option value="">All Difficulties</option>
              <option value="EASY">Easy</option>
              <option value="MEDIUM">Medium</option>
              <option value="HARD">Hard</option>
              <option value="VERY_HARD">Very Hard</option>
            </select>
            <button type="button" onClick={loadQuestions} className="btn-primary py-2 px-4 text-xs">
              Load Questions
            </button>
          </div>

          {loading ? (
            <div className="card p-10 text-center">
              <Loader2 className="w-6 h-6 animate-spin text-brand-600 mx-auto" />
            </div>
          ) : !current ? (
            <div className="card p-10 text-center text-gray-500">
              No published practice questions match this filter yet. Try selecting All Subjects.
            </div>
          ) : (
            <div className="card p-6 space-y-5">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span className="font-bold text-brand-700">
                  Question {idx + 1} of {questions.length} · {current.subject?.name || 'General'} ({current.difficulty})
                </span>
                <button type="button" onClick={() => handleBookmark(current.id)} className="tap inline-flex items-center gap-1 text-gray-600 hover:text-brand-700 font-semibold">
                  <Bookmark className="w-3.5 h-3.5" /> {bookmarkedIds.includes(current.id) ? 'Bookmarked' : 'Bookmark'}
                </button>
              </div>

              <p className="text-base font-medium text-gray-900 leading-relaxed whitespace-pre-line">{current.text}</p>
              {current.diagramUrl && <QuestionAttachment key={current.id} url={current.diagramUrl} />}
              {current.type === 'MULTI_MCQ' && <p className="text-xs font-semibold text-brand-700">Select all correct options.</p>}

              {['NUMERICAL', 'INTEGER', 'SHORT_ANSWER'].includes(current.type) ? (
                <input aria-label="Enter your answer"
                  value={textAns}
                  onChange={(e) => setTextAns(e.target.value)}
                  placeholder="Enter your answer..."
                  className="input-field max-w-sm"
                />
              ) : (
                <div className="space-y-2">
                  {current.options.map((opt, i) => {
                    const picked = selectedIds.includes(opt.id);
                    const isRight = feedback?.correctOptionIds.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => pickOption(opt.id)}
                        className={`w-full text-left p-3.5 rounded-xl border text-sm flex items-center gap-3 ${
                          feedback
                            ? isRight
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                              : picked
                              ? 'bg-red-50 border-red-400 text-red-900'
                              : 'bg-gray-50 border-gray-100 text-gray-500'
                            : picked
                            ? 'bg-brand-50 border-brand-500 text-brand-900 font-semibold'
                            : 'bg-white border-gray-200 hover:border-brand-300'
                        }`}
                      >
                        <span className="w-6 h-6 rounded-full border flex items-center justify-center text-xs shrink-0">
                          {String.fromCharCode(65 + i)}
                        </span>
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {feedback && (
                <div className={`p-4 rounded-xl border text-sm space-y-1 ${
                  feedback.isCorrect ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'
                }`}>
                  <p className="font-bold flex items-center gap-1.5">
                    {feedback.isCorrect ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                    {feedback.isCorrect ? 'Correct!' : 'Incorrect — saved to Error Notebook for revision.'}
                  </p>
                  {feedback.explanation && <p className="text-xs leading-relaxed">{feedback.explanation}</p>}
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-gray-100">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => goTo(idx - 1)}
                  className="btn-secondary text-xs px-4 py-2 disabled:opacity-40"
                >
                  Previous
                </button>
                <div className="flex items-center gap-2">
                  {!feedback && (
                    <button
                      type="button"
                      disabled={checking || (selectedIds.length === 0 && !textAns.trim())}
                      onClick={handleCheck}
                      className="btn-primary text-xs px-5 py-2"
                    >
                      {checking ? 'Checking...' : 'Check Answer'}
                    </button>
                  )}
                  {idx < questions.length - 1 && (
                    <button
                      type="button"
                      onClick={() => goTo(idx + 1)}
                      className="btn-secondary text-xs px-4 py-2"
                    >
                      Next Question →
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          {errors.length === 0 ? (
            <div className="card p-10 text-center text-gray-500">
              Your Error Notebook is empty! Any incorrect answers in tests or practice drills are automatically collected here.
            </div>
          ) : (
            errors.map((err) => (
              <div key={err.id} className="card p-5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-brand-700">
                    {err.question.subject?.name || 'Subject'} · {err.question.difficulty}
                  </span>
                  <button
                    type="button"
                    onClick={() => resolveError(err.id, !err.resolved)}
                    className={`px-3 py-1 rounded-full font-semibold ${
                      err.resolved ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {err.resolved ? 'Resolved ✓' : 'Mark Resolved'}
                  </button>
                </div>
                <p className="text-sm font-medium text-gray-900">{err.question.text}</p>
                <p className="text-xs text-emerald-800">
                  <strong>Correct answer:</strong>{' '}
                  {err.question.options.filter((o) => o.isCorrect).map((o) => o.text).join(', ') || '—'}
                </p>
                {err.question.explanation && (
                  <p className="text-xs text-gray-600 bg-slate-50 p-3 rounded-xl">{err.question.explanation}</p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
