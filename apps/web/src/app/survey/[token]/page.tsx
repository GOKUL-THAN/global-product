'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, inputCls, ErrorNote } from '@/components/ui';

export default function TakeSurvey() {
  const { token } = useParams<{ token: string }>();
  const [survey, setSurvey] = useState<any>(null); const [answers, setAnswers] = useState<Record<string, any>>({}); const [err, setErr] = useState(''); const [done, setDone] = useState(false);
  useEffect(() => { api(`/public/surveys/${token}`, { auth: false }).then(setSurvey).catch((e) => setErr(errMsg(e))); }, [token]);
  const set = (k: string, v: unknown) => setAnswers((a) => ({ ...a, [k]: v }));
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    try { await post(`/public/surveys/${token}`, { answers }, false); setDone(true); } catch (x) { setErr(errMsg(x)); }
  }
  if (done) return <p role="status" className="p-10 text-center">Thank you for your answers.</p>;
  if (!survey) return <p role={err ? 'alert' : undefined} className="p-10 text-center text-muted">{err || 'Loading…'}</p>;
  const scale = (q: any, from: number, to: number) => <div className="flex flex-wrap gap-3">{Array.from({ length: to - from + 1 }, (_, i) => i + from).map((n) => <label key={n}><input type="radio" name={q.key} required={q.required} checked={answers[q.key] === n} onChange={() => set(q.key, n)} /> {n}</label>)}</div>;
  return (
    <main className="mx-auto max-w-xl p-8"><form onSubmit={submit} className="space-y-5 text-sm">
      <h1 className="text-2xl font-semibold">{survey.title}</h1>
      {survey.questions.map((q: any) => <fieldset key={q.key} className="space-y-1"><legend className="font-medium">{q.label}{q.required && ' *'}</legend>
        {q.type === 'text' ? <textarea aria-label={q.label} required={q.required} rows={3} maxLength={2000} className={inputCls} value={answers[q.key] ?? ''} onChange={(e) => set(q.key, e.target.value)} />
          : q.type === 'rating' ? scale(q, 1, 5) : q.type === 'nps' ? scale(q, 0, 10)
          : q.options.map((o: string) => <label key={o} className="block"><input type={q.type === 'multi' ? 'checkbox' : 'radio'} name={q.key} required={q.required && q.type === 'choice'} checked={q.type === 'multi' ? (answers[q.key] ?? []).includes(o) : answers[q.key] === o} onChange={(e) => set(q.key, q.type === 'multi' ? (e.target.checked ? [...(answers[q.key] ?? []), o] : (answers[q.key] ?? []).filter((x: string) => x !== o)) : o)} /> {o}</label>)}
      </fieldset>)}
      <ErrorNote>{err}</ErrorNote>
      <button className={btn}>Submit</button>
    </form></main>
  );
}
