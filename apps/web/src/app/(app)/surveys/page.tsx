'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, Modal, useList } from '@/components/ui';
import { useRun } from '@/components/feature';

const HELP = 'One question per line: Question | text, rating, nps, choice or multi | option1; option2 (add ! before the question to require it)';
const parse = (text: string) => text.split('\n').filter((l) => l.trim()).map((line, i) => {
  const [label, type, options] = line.split('|').map((s) => s.trim());
  return { key: `q${i + 1}`, label: label.replace(/^!/, ''), required: label.startsWith('!'), type: type || 'text', options: options ? options.split(';').map((s) => s.trim()).filter(Boolean) : undefined };
});

export default function Surveys() {
  const list = useList<any>(() => api('/surveys'), []);
  const [adding, setAdding] = useState(false); const [results, setResults] = useState<any>(null);
  const { run, note } = useRun(list.reload);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Surveys</h1><button className={btn} onClick={() => setAdding(true)}>New survey</button></div>
      {note}
      <DataTable rows={list.data} error={list.error} empty="No surveys yet" columns={[
        { header: 'Title', cell: (r: any) => r.title }, { header: 'Status', cell: (r: any) => r.status }, { header: 'Responses', cell: (r: any) => r.responses },
        { header: 'Link', cell: (r: any) => (r.status === 'OPEN' ? <a className="text-accent-text" href={`/survey/${r.publicToken}`} target="_blank">open</a> : '—') },
        { header: '', key: 'a', cell: (r: any) => <span className="flex flex-wrap gap-2">
          <button className={btn2} onClick={() => run(() => post(`/surveys/${r.id}/status`, { status: r.status === 'OPEN' ? 'CLOSED' : 'OPEN' }))}>{r.status === 'OPEN' ? 'Close' : 'Open'}</button>
          <button className={btn2} onClick={() => run(async () => setResults(await api(`/surveys/${r.id}/results`)), '')}>Results</button>
          <button className={btn2} onClick={() => confirm(`Delete "${r.title}" and its answers?`) && run(() => api(`/surveys/${r.id}`, { method: 'DELETE' }), 'Deleted')}>Delete</button></span> },
      ]} />
      {adding && <FormModal title="New survey" onClose={() => setAdding(false)} onSubmit={async (v) => { await post('/surveys', { title: v.title, questions: parse(v.questions) }); list.reload(); }}
        fields={[{ name: 'title', label: 'Title', required: true }, { name: 'questions', label: HELP, type: 'textarea', required: true }]} />}
      {results && <Modal title={`${results.title}: ${results.responses} responses`} onClose={() => setResults(null)}>
        <ul className="max-h-[60vh] space-y-3 overflow-y-auto text-sm">{results.questions.map((q: any) => <li key={q.key}><b>{q.label}</b> <span className="text-faint">({q.answered} answered)</span>
          {q.average !== undefined && <p>Average {q.average ?? '—'}{q.score !== undefined && ` · NPS ${q.score ?? '—'}`}</p>}
          {q.counts && <ul>{Object.entries(q.counts).map(([k, n]) => <li key={k}>{k}: {String(n)}</li>)}</ul>}
          {q.answers && <ul className="list-disc ps-5">{q.answers.map((a: string, i: number) => <li key={i}>{a}</li>)}</ul>}</li>)}</ul>
      </Modal>}
    </div>
  );
}
