'use client';

import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Loader2, PlayCircle } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import { formatDate } from '@/lib/dates';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface Item { id: string; title: string; description: string | null; type: string; url: string | null; isPublished: boolean; className: string | null; subject: string | null; canChange: boolean }
interface Named { id: string; name: string }
interface Data { resources: Item[]; recordings: { id: string; title: string; startTime: string; recordingUrl: string }[]; classes: Named[]; subjects: Named[]; canAdd: boolean }

const TYPES = ['NOTES', 'WORKSHEET', 'FORMULA_SHEET', 'VIDEO', 'LINK', 'DOCUMENT'];
const label = (type: string) => type.replace(/_/g, ' ').toLowerCase();

export default function LibraryDesk() {
  const [data, setData] = useState<Data | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<Data>('/api/library');
    if (res.ok) setData(res.data);
    else {
      setData({ resources: [], recordings: [], classes: [], subjects: [], canAdd: false });
      setNotice({ type: 'error', message: res.error });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const add = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setNotice(null);
    const res = await fetch('/api/library', { method: 'POST', body: new FormData(form) });
    const body = await res.json().catch(() => ({}));
    setNotice(res.ok ? { type: 'success', message: 'Added to the library.' } : { type: 'error', message: body.error ?? 'Upload failed.' });
    if (res.ok) {
      form.reset();
      await load();
    }
    setBusy(false);
  };

  const change = async (body: { id: string; isPublished?: boolean; remove?: boolean }) => {
    const res = await apiRequest('/api/library', 'PATCH', body);
    if (res.ok) load();
    else setNotice({ type: 'error', message: res.error });
  };

  const needle = query.trim().toLowerCase();
  const shown = data?.resources.filter((r) => `${r.title} ${r.subject ?? ''} ${label(r.type)}`.toLowerCase().includes(needle)) ?? [];

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Study Library</h1>
        <p className="mt-1 text-sm text-gray-500">Notes, worksheets, links and class recordings.</p>
      </div>

      <Notice notice={notice} />

      {data?.canAdd && (
        <form onSubmit={add} className="card grid gap-3 p-4 sm:grid-cols-3">
          <input name="title" required minLength={3} maxLength={150} placeholder="Title" aria-label="Title" className="input-field sm:col-span-3" />
          <input name="description" maxLength={500} placeholder="Short description (optional)" aria-label="Description" className="input-field sm:col-span-3" />
          <select name="type" aria-label="Type" className="input-field">{TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
          <select name="classId" aria-label="Class" className="input-field"><option value="">All classes</option>{data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select name="subjectId" aria-label="Subject" className="input-field"><option value="">Any subject</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <label className="block text-sm text-gray-700">File (up to 3 MB)<input name="file" type="file" className="input-field mt-1" /></label>
          <label className="block text-sm text-gray-700 sm:col-span-2">or a link<input name="externalUrl" type="url" placeholder="https://" className="input-field mt-1" /></label>
          <button type="submit" disabled={busy} className="btn-primary px-4 py-2 text-sm sm:justify-self-start">{busy ? 'Adding...' : 'Add material'}</button>
        </form>
      )}

      {!data ? (
        <div className="card p-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-600" /></div>
      ) : (
        <>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the library" aria-label="Search the library" className="input-field" />
          {shown.length === 0 ? <p className="card p-8 text-center text-sm text-gray-500">No material found.</p> : (
            <div className="grid gap-3 sm:grid-cols-2">
              {shown.map((r) => (
                <article key={r.id} className="card space-y-1 p-4 text-sm">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-brand-700">{[label(r.type), r.subject, r.className].filter(Boolean).join(' · ')}</p>
                  <h2 className="font-bold text-gray-900">{r.title}</h2>
                  {r.description && <p className="text-gray-600">{r.description}</p>}
                  <div className="flex flex-wrap gap-4 pt-1">
                    {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline">Open <ExternalLink className="h-3.5 w-3.5" /></a>}
                    {r.canChange && (
                      <>
                        <button type="button" onClick={() => change({ id: r.id, isPublished: !r.isPublished })} className="text-xs font-semibold text-gray-500 hover:underline">{r.isPublished ? 'Hide from students' : 'Show to students'}</button>
                        <button type="button" onClick={() => window.confirm(`Delete "${r.title}"? This cannot be undone.`) && change({ id: r.id, remove: true })} className="text-xs font-semibold text-red-600 hover:underline">Delete</button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {data.recordings.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-display font-bold text-gray-900">Class recordings</h2>
              {data.recordings.map((s) => (
                <a key={s.id} href={s.recordingUrl} target="_blank" rel="noopener noreferrer" className="card flex items-center gap-3 p-4 text-sm">
                  <PlayCircle className="h-5 w-5 text-brand-600" aria-hidden="true" />
                  <span className="font-semibold text-gray-900">{s.title}</span>
                  <span className="ml-auto text-xs text-gray-500">{formatDate(s.startTime)}</span>
                </a>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
