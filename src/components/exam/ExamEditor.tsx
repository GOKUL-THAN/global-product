'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import QuestionAttachment from '@/components/exam/QuestionAttachment';
import { apiRequest } from '@/lib/clientApi';
import { EXAM_CATEGORIES, EXAM_LANGUAGES, MAX_EXAM_QUESTIONS, type ExamConfig } from '@/lib/examRules';

interface Named { id: string; name: string }
interface Question { id: string; number: number; text: string; attachment: string | null; marks: number; options: { text: string; isCorrect: boolean }[]; typed: string }
interface Data {
  test: {
    title: string; category: string; durationMinutes: number; totalMarks: number; negativeMarking: boolean; passingMarks: number | null; maxAttempts: number;
    availableFrom: string | null; availableUntil: string | null; showResults: string; isPublished: boolean; marksPerQuestion: number | null; negativePerQuestion: number | null;
  };
  config: ExamConfig;
  attempts: number;
  questions: Question[];
  students: Named[];
  batches: Named[];
  classes: Named[];
}

/** A stored time as the value of a date-and-time box, in the browser's own time zone. */
const local = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const numberOrNull = (v: string) => (v === '' ? null : Number(v));

const formOf = ({ test, config }: Data) => ({
  title: test.title, category: test.category, subject: config.subject, language: config.language, instructions: config.instructions,
  durationMinutes: String(test.durationMinutes), marksPerQuestion: String(test.marksPerQuestion ?? ''), negativePerQuestion: String(test.negativePerQuestion ?? ''),
  negativeMarking: test.negativeMarking, passingMarks: String(test.passingMarks ?? ''), maxAttempts: String(test.maxAttempts),
  availableFrom: local(test.availableFrom), availableUntil: local(test.availableUntil), showResults: test.showResults, isPublished: test.isPublished,
  maxViolations: String(config.maxViolations), onLimit: config.onLimit as string,
  studentIds: config.studentIds, batchIds: config.batchIds, classIds: config.classIds,
});

function Picker({ label, options, chosen, onChange }: { label: string; options: Named[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  const [search, setSearch] = useState('');
  if (!options.length) return null;
  const set = new Set(chosen);
  return (
    <details className="rounded-xl border border-gray-200 p-3 text-sm">
      <summary className="cursor-pointer font-semibold text-gray-800">{label}: {options.filter((o) => set.has(o.id)).length} chosen</summary>
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" aria-label={`Search ${label}`} className="input-field mt-2" />
      <ul className="mt-2 max-h-48 overflow-y-auto">
        {options.filter((o) => o.name.toLowerCase().includes(search.toLowerCase())).map((o) => (
          <li key={o.id}>
            <label className="flex items-center gap-2 py-1">
              <input type="checkbox" checked={set.has(o.id)} onChange={(e) => onChange(e.target.checked ? [...chosen, o.id] : chosen.filter((id) => id !== o.id))} />
              {o.name}
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function ExamEditor({ testId, base }: { testId: string; base: string }) {
  const router = useRouter();
  const url = `/api/teacher/tests/${testId}`;
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<ReturnType<typeof formOf> | null>(null);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [paste, setPaste] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [search, setSearch] = useState('');
  const [bank, setBank] = useState<{ id: string; text: string; difficulty: string }[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  const load = useCallback(async () => {
    const res = await apiRequest<Data>(url);
    if (!res.ok) return setNotice({ type: 'error', message: res.error });
    setData(res.data);
    setForm(formOf(res.data));
  }, [url]);

  useEffect(() => { load(); }, [load]);

  if (!data || !form) return notice ? <Notice notice={notice} /> : <p className="text-sm text-gray-500">Loading…</p>;

  const set = (patch: Partial<NonNullable<typeof form>>) => setForm({ ...form, ...patch });
  const locked = data.attempts > 0 || data.test.isPublished;

  const send = async (method: string, body: object, done: string) => {
    setBusy(true);
    setNotice(null);
    const res = await apiRequest(url, method, body);
    setNotice(res.ok ? { type: 'success', message: done } : { type: 'error', message: res.error });
    if (res.ok) await load();
    setBusy(false);
    return res.ok;
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    send('PATCH', {
      ...form,
      durationMinutes: Number(form.durationMinutes), maxAttempts: Number(form.maxAttempts), maxViolations: Number(form.maxViolations),
      marksPerQuestion: numberOrNull(form.marksPerQuestion), negativePerQuestion: numberOrNull(form.negativePerQuestion), passingMarks: numberOrNull(form.passingMarks),
      availableFrom: form.availableFrom ? new Date(form.availableFrom).toISOString() : '',
      availableUntil: form.availableUntil ? new Date(form.availableUntil).toISOString() : '',
    }, 'Exam saved.');
  };

  const findInBank = async () => {
    const res = await apiRequest<{ bank: { id: string; text: string; difficulty: string }[] }>(`${url}?bank=${encodeURIComponent(search)}`);
    if (res.ok) { setBank(res.data.bank); setPicked([]); }
    else setNotice({ type: 'error', message: res.error });
  };

  const field = (label: string, key: 'durationMinutes' | 'marksPerQuestion' | 'negativePerQuestion' | 'passingMarks' | 'maxAttempts' | 'maxViolations', min: number) => (
    <label className="text-xs font-semibold text-gray-600">{label}
      <input type="number" min={min} step="any" value={form[key]} onChange={(e) => set({ [key]: e.target.value })} className="input-field mt-1" />
    </label>
  );

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href={base} className="text-xs font-semibold text-brand-700">← All exams</Link>
          <h1 className="text-2xl font-display font-bold text-gray-900">{data.test.title}</h1>
          <p className="text-sm text-gray-500">{data.questions.length} of {MAX_EXAM_QUESTIONS} questions · {data.test.totalMarks} marks · {data.test.isPublished ? 'Published' : 'Draft'} · {data.attempts} attempts</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setPreview(!preview)} className="btn-secondary px-4 py-2 text-xs">{preview ? 'Back to editing' : 'Preview as student'}</button>
          <Link href={`${base}/${testId}/report`} className="btn-secondary px-4 py-2 text-xs">Results &amp; reports</Link>
        </div>
      </div>
      <Notice notice={notice} />

      {preview ? (
        <ol className="space-y-3">
          {data.questions.map((q, i) => (
            <li key={q.id} className="card space-y-2 p-4 text-sm">
              <p className="whitespace-pre-line font-medium text-gray-900">{i + 1}. {q.text}</p>
              {q.attachment && i === data.questions.findIndex((o) => o.attachment === q.attachment) && <QuestionAttachment url={q.attachment} />}
              <ul className="space-y-1">{q.options.map((o, n) => <li key={n} className="rounded-lg border border-gray-200 px-3 py-2">{String.fromCharCode(65 + n)}. {o.text}</li>)}</ul>
            </li>
          ))}
        </ol>
      ) : (
        <>
          <form onSubmit={save} className="card space-y-3 p-4">
            <h2 className="font-display font-bold text-gray-900">Settings</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-gray-600 sm:col-span-2">Title<input required minLength={2} value={form.title} onChange={(e) => set({ title: e.target.value })} className="input-field mt-1" /></label>
              <label className="text-xs font-semibold text-gray-600">Category
                <select value={form.category} onChange={(e) => set({ category: e.target.value })} className="input-field mt-1">
                  <option value="">Class test</option>
                  {EXAM_CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-gray-600">Subject<input value={form.subject} maxLength={100} onChange={(e) => set({ subject: e.target.value })} className="input-field mt-1" /></label>
              <label className="text-xs font-semibold text-gray-600">Language
                <select value={form.language} onChange={(e) => set({ language: e.target.value })} className="input-field mt-1">{EXAM_LANGUAGES.map((l) => <option key={l}>{l}</option>)}</select>
              </label>
              {field('Duration (minutes)', 'durationMinutes', 1)}
              {field('Marks per question', 'marksPerQuestion', 0.25)}
              {field('Negative marks per wrong answer', 'negativePerQuestion', 0)}
              {field('Passing marks', 'passingMarks', 0)}
              {field('Attempts allowed', 'maxAttempts', 1)}
              <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={form.negativeMarking} onChange={(e) => set({ negativeMarking: e.target.checked })} /> Negative marking</label>
              <label className="text-xs font-semibold text-gray-600">Opens (optional)<input type="datetime-local" value={form.availableFrom} onChange={(e) => set({ availableFrom: e.target.value })} className="input-field mt-1" /></label>
              <label className="text-xs font-semibold text-gray-600">Closes (optional)<input type="datetime-local" value={form.availableUntil} onChange={(e) => set({ availableUntil: e.target.value })} className="input-field mt-1" /></label>
              <label className="text-xs font-semibold text-gray-600">Students see correct answers
                <select value={form.showResults} onChange={(e) => set({ showResults: e.target.value })} className="input-field mt-1">
                  <option value="AFTER_SUBMIT">After they submit</option><option value="AFTER_DEADLINE">After the closing time</option><option value="MANUAL">Never (score only)</option>
                </select>
              </label>
              {field('Violation limit', 'maxViolations', 1)}
              <label className="text-xs font-semibold text-gray-600">When the limit is reached
                <select value={form.onLimit} onChange={(e) => set({ onLimit: e.target.value })} className="input-field mt-1"><option value="SUBMIT">Submit the exam automatically</option><option value="FLAG">Flag it for the teacher only</option></select>
              </label>
              <label className="text-xs font-semibold text-gray-600 sm:col-span-2">Instructions for students<textarea rows={3} maxLength={2000} value={form.instructions} onChange={(e) => set({ instructions: e.target.value })} className="input-field mt-1" /></label>
            </div>
            <p className="text-xs text-gray-500">Assign to chosen students, batches or classes. If nothing is chosen, everyone on the course (or every student, with no course) can take it.</p>
            <Picker label="Students" options={data.students} chosen={form.studentIds} onChange={(studentIds) => set({ studentIds })} />
            <Picker label="Batches" options={data.batches} chosen={form.batchIds} onChange={(batchIds) => set({ batchIds })} />
            <Picker label="Classes" options={data.classes} chosen={form.classIds} onChange={(classIds) => set({ classIds })} />
            <label className="flex items-center gap-2 text-sm font-semibold text-gray-900"><input type="checkbox" checked={form.isPublished} onChange={(e) => set({ isPublished: e.target.checked })} /> Published: students can see it</label>
            <button disabled={busy} className="btn-primary px-5 py-2 text-sm">Save settings</button>
          </form>

          <div className="card space-y-3 p-4">
            <h2 className="font-display font-bold text-gray-900">Questions</h2>
            {locked && <p className="text-sm text-amber-800">{data.attempts > 0 ? 'Students have attempted this exam, so its questions are locked.' : 'Unpublish the exam to change its questions.'}</p>}
            {!locked && (
              <>
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold text-brand-700">Type or paste questions</summary>
                  <textarea rows={8} value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Questions" placeholder={'1. What is 2 + 3?\nA) 4\nB) 5\nC) 6\nD) 7\nAnswer: B'} className="input-field mt-2 font-mono text-xs" />
                  <button type="button" disabled={busy || !paste.trim()} onClick={async () => { if (await send('POST', { action: 'ADD_TEXT', text: paste }, 'Questions added.')) setPaste(''); }} className="btn-primary mt-2 px-4 py-2 text-xs">Add questions</button>
                </details>
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold text-brand-700">Add from the question bank</summary>
                  <div className="mt-2 flex gap-2">
                    <input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && findInBank()} placeholder="Search question text" aria-label="Search the question bank" className="input-field flex-1" />
                    <button type="button" onClick={findInBank} className="btn-secondary px-4 py-2 text-xs">Search</button>
                  </div>
                  {bank && (
                    <>
                      <ul className="mt-2 max-h-64 divide-y divide-gray-100 overflow-y-auto">
                        {bank.map((q) => (
                          <li key={q.id}><label className="flex gap-2 py-1.5"><input type="checkbox" checked={picked.includes(q.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, q.id] : picked.filter((id) => id !== q.id))} /><span>[{q.difficulty}] {q.text.slice(0, 160)}</span></label></li>
                        ))}
                        {!bank.length && <li className="py-2 text-gray-500">Nothing found.</li>}
                      </ul>
                      <button type="button" disabled={busy || !picked.length} onClick={async () => { if (await send('POST', { action: 'ADD_BANK', questionIds: picked }, 'Questions added.')) setBank(null); }} className="btn-primary mt-2 px-4 py-2 text-xs">Add {picked.length} chosen</button>
                    </>
                  )}
                </details>
                <p className="text-xs text-gray-500">To upload Word, Excel, PDF or picture files, use the upload boxes on the Question Bank page, or “Upload a Whole Question Paper” on the Tests page.</p>
              </>
            )}
            <ol className="divide-y divide-gray-100 text-sm">
              {data.questions.map((q, i) => (
                <li key={q.id} className="py-2">
                  {editing?.id === q.id ? (
                    <div className="space-y-2">
                      <textarea rows={8} value={editing.text} onChange={(e) => setEditing({ id: q.id, text: e.target.value })} aria-label={`Question ${i + 1}`} className="input-field font-mono text-xs" />
                      <div className="flex gap-3">
                        <button type="button" disabled={busy} onClick={async () => { if (await send('POST', { action: 'EDIT', testQuestionId: q.id, text: editing.text }, 'Question saved.')) setEditing(null); }} className="btn-primary px-4 py-1.5 text-xs">Save</button>
                        <button type="button" onClick={() => setEditing(null)} className="text-xs font-semibold text-gray-500">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="whitespace-pre-line text-gray-900">{i + 1}. {q.text}</p>
                      <p className="text-xs text-gray-500">{q.options.map((o) => (o.isCorrect ? `✓ ${o.text}` : o.text)).join('  ·  ')} · {q.marks} marks</p>
                      {!locked && (
                        <div className="flex gap-3 text-xs font-semibold">
                          <button type="button" onClick={() => setEditing({ id: q.id, text: q.typed })} className="text-brand-700 hover:underline">Edit</button>
                          <button type="button" onClick={() => window.confirm(`Remove question ${i + 1}?`) && send('POST', { action: 'REMOVE', testQuestionId: q.id }, 'Removed.')} className="text-red-600 hover:underline">Remove</button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
              {!data.questions.length && <li className="py-3 text-gray-500">No questions yet.</li>}
            </ol>
          </div>

          {data.attempts === 0 && (
            <button type="button" onClick={async () => { if (window.confirm('Delete this exam?') && (await send('POST', { action: 'DELETE_EXAM' }, 'Deleted.'))) router.push(base); }} className="text-xs font-semibold text-red-600 hover:underline">Delete this exam</button>
          )}
        </>
      )}
    </div>
  );
}
