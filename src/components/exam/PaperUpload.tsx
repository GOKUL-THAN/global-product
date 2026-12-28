'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import { useEffect } from 'react';

export default function PaperUpload() {
  const [tests, setTests] = useState<{ id: string; title: string }[]>([]);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiRequest<{ tests: { id: string; title: string }[] }>('/api/teacher/question-import').then((res) => {
      if (res.ok) setTests(res.data.tests);
    });
  }, []);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/teacher/question-paper', { method: 'POST', body: new FormData(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setNotice({ type: 'error', message: data.error || 'Upload failed.' });
      else {
        setNotice({ type: 'success', message: `${data.imported} questions added. Open Tests, choose who can write it, and publish.` });
        form.reset();
      }
    } catch {
      setNotice({ type: 'error', message: 'Network error. Please try again.' });
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="card p-6 space-y-3">
      <h2 className="font-display font-bold text-sm text-gray-900">Upload a Whole Question Paper</h2>
      <p className="text-xs text-gray-500">
        For PDFs, scanned or handwritten papers and equations. Save other file types as PDF first. Students read the paper on screen and pick their answers.
      </p>
      <label className="block text-xs font-semibold text-gray-600">
        Paper (PDF or picture, up to 3 MB)
        <input type="file" name="file" required accept="application/pdf,image/png,image/jpeg,image/webp" className="mt-1 block w-full text-sm font-normal" />
      </label>
      <label className="block text-xs font-semibold text-gray-600">
        Answer key in order, separated by commas (B, A, AC, 12)
        <textarea name="answerKey" required rows={2} className="input-field py-2 text-sm mt-1 font-normal" />
      </label>
      <label className="block text-xs font-semibold text-gray-600">
        Add to an empty draft test (create one under Tests)
        <select name="testId" required className="input-field py-2 text-sm mt-1 font-normal">
          <option value="">Choose a test</option>
          {tests.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
      </label>
      <Notice notice={notice} />
      <button type="submit" disabled={busy} className="btn-primary text-xs px-4 py-2">{busy ? 'Uploading…' : 'Create Questions'}</button>
    </form>
  );
}
