'use client';

import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import type { ImportResult } from '@/lib/questionImport';

export default function QuestionImport({ onImported }: { onImported?: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [tests, setTests] = useState<{ id: string; title: string }[]>([]);
  const [testId, setTestId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    apiRequest<{ tests: { id: string; title: string }[] }>('/api/teacher/question-import').then((res) => {
      if (res.ok) setTests(res.data.tests);
    });
  }, []);

  const send = async (chosen: File, save: boolean) => {
    setBusy(true);
    setNotice(null);
    const form = new FormData();
    form.set('file', chosen);
    if (save) {
      form.set('save', '1');
      form.set('testId', testId);
    }
    try {
      const res = await fetch('/api/teacher/question-import', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setNotice({ type: 'error', message: data.error || 'Upload failed.' });
      else if (!save) setPreview(data);
      else {
        setNotice({
          type: 'success',
          message: testId
            ? `${data.imported} questions added to the test. Students see them after the academic team publishes it.`
            : `${data.imported} questions saved as drafts.`,
        });
        setPreview(null);
        setFile(null);
        if (input.current) input.current.value = '';
        onImported?.();
      }
    } catch {
      setNotice({ type: 'error', message: 'Network error. Please try again.' });
    }
    setBusy(false);
  };

  return (
    <div className="card p-6 space-y-3">
      <div>
        <h2 className="font-display font-bold text-sm text-gray-900">Upload Question Paper / File</h2>
        <p className="text-xs text-gray-500 mt-1">
          Upload a PDF, Word (.docx), OpenDocument (.odt), PowerPoint (.pptx), Excel (.xlsx), CSV, RTF, or text file (up to 5 MB). Questions and their answers are extracted automatically from the file.
        </p>
      </div>
      <input
        ref={input}
        type="file"
        accept=".pdf,.docx,.xlsx,.csv,.tsv,.odt,.pptx,.rtf,.txt,.md"
        aria-label="Question file"
        onChange={(e) => {
          const chosen = e.target.files?.[0] ?? null;
          setFile(chosen);
          setPreview(null);
          if (chosen) send(chosen, false);
        }}
        className="block w-full text-sm"
      />
      <details className="text-xs text-gray-600">
        <summary className="cursor-pointer font-semibold">Supported file layout</summary>
        <p className="mt-2">PDF, Word, OpenDocument, PowerPoint, RTF or text file (include answers inline after each question, or as an Answer Key section at the end of the same file):</p>
        <pre className="mt-1 rounded-lg bg-slate-50 p-3 whitespace-pre-wrap">{'1. What is 2 + 3?\nA) 4\nB) 5\nC) 6\nD) 7\nAnswer: B\nMarks: 4\nExplanation: 2 + 3 = 5\n\n— or at the end of the file —\nAnswer Key:\n1. B'}</pre>
        <p className="mt-2">Excel or CSV: the first row holds the headings Question, A, B, C, D, Answer, Marks, Explanation.</p>
        <p className="mt-2">Two letters in Answer (A, C) make a multiple-answer question. No options makes a numerical or short-answer question.</p>
      </details>

      <Notice notice={notice} />
      {busy && <p className="text-xs text-gray-500">Working…</p>}

      {preview && file && (
        <div className="space-y-3">
          {preview.errors.length > 0 && (
            <ul role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 space-y-1">
              {preview.errors.slice(0, 20).map((error) => <li key={error}>{error}</li>)}
            </ul>
          )}
          <p className="text-xs font-semibold text-gray-700">{preview.questions.length} questions read. Check them before saving.</p>
          <ol className="max-h-72 overflow-y-auto divide-y divide-gray-100 rounded-xl border border-gray-100 text-xs">
            {preview.questions.map((q, i) => (
              <li key={i} className="p-3">
                <p className="font-medium text-gray-900 whitespace-pre-line">{i + 1}. {q.text}</p>
                <p className="text-gray-500 mt-1">
                  {q.options.map((o) => (o.isCorrect ? `✓ ${o.text}` : o.text)).join('  ·  ')}
                </p>
              </li>
            ))}
          </ol>
          {preview.errors.length === 0 && (
            <div className="flex flex-wrap gap-3">
              <select aria-label="Add to test" value={testId} onChange={(e) => setTestId(e.target.value)} className="input-field py-2 text-sm max-w-xs">
                <option value="">Question bank only</option>
                {tests.map((t) => <option key={t.id} value={t.id}>Add to test: {t.title}</option>)}
              </select>
              <button type="button" disabled={busy} onClick={() => send(file, true)} className="btn-primary text-xs px-4 py-2">
                <Upload className="w-4 h-4" /> Save {preview.questions.length} Questions
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
