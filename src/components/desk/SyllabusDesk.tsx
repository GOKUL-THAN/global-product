'use client';

import type { ChapterMarks } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

interface Subject { id: string; name: string; chapters: { id: string; name: string }[] }
interface Student { id: string; name: string; subjects: Subject[]; marks: ChapterMarks; taught: string[] }
interface ClassRow { id: string; name: string; subjects: Subject[]; taught: string[]; learned: Record<string, number>; students: number }
interface Data { mode: 'student' | 'parent' | 'teacher'; students?: Student[]; classes?: ClassRow[] }

const percent = (done: number, all: number) => (all ? Math.round((done / all) * 100) : 0);

export default function SyllabusDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/syllabus');

  return (
    <Frame title="Syllabus Tracker" subtitle={data?.mode === 'teacher' ? 'Tick the chapters you have taught, and see how many students say they know them.' : 'Which chapters are taught, learned and revised.'} notice={notice} loading={!data}>
      {data?.students?.map((s) => (
        <section key={s.id} className="space-y-2">
          {data.mode === 'parent' && <h2 className="font-display text-lg font-bold text-gray-900">{s.name}</h2>}
          {!s.subjects.length && <Empty>No chapters are set up for this class yet.</Empty>}
          {s.subjects.map((subject) => (
            <details key={subject.id} className="card p-4 text-sm">
              <summary className="cursor-pointer font-bold text-gray-900">{subject.name} · {percent(subject.chapters.filter((c) => s.marks[c.id]).length, subject.chapters.length)}% learned</summary>
              <ul className="mt-2 divide-y divide-gray-100">
                {subject.chapters.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="flex-1">{c.name}{s.taught.includes(c.id) && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">Taught</span>}</span>
                    {data.mode === 'student' ? (
                      <select value={s.marks[c.id] ?? ''} disabled={busy} onChange={(e) => send({ chapterId: c.id, status: e.target.value }, 'Saved.')} aria-label={`Progress for ${c.name}`} className="input-field w-40">
                        <option value="">Not started</option><option value="LEARNED">Learned</option><option value="REVISED">Revised</option>
                      </select>
                    ) : <span className="text-xs text-gray-500">{s.marks[c.id] === 'REVISED' ? 'Revised' : s.marks[c.id] ? 'Learned' : 'Not yet'}</span>}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      ))}

      {data?.classes && !data.classes.length && <Empty>No classes with students yet.</Empty>}
      {data?.classes?.map((row) => {
        const chapters = row.subjects.flatMap((s) => s.chapters);
        return (
          <section key={row.id} className="space-y-2">
            <h2 className="font-display text-lg font-bold text-gray-900">{row.name} · {percent(chapters.filter((c) => row.taught.includes(c.id)).length, chapters.length)}% taught</h2>
            {!row.subjects.length && <Empty>No chapters are set up for this class yet.</Empty>}
            {row.subjects.map((subject) => (
              <details key={subject.id} className="card p-4 text-sm">
                <summary className="cursor-pointer font-bold text-gray-900">{subject.name}</summary>
                <ul className="mt-2 divide-y divide-gray-100">
                  {subject.chapters.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 py-2">
                      <label className="flex flex-1 items-center gap-2">
                        <input type="checkbox" checked={row.taught.includes(c.id)} disabled={busy} onChange={(e) => send({ classId: row.id, chapterId: c.id, status: e.target.checked ? 'LEARNED' : '' }, 'Saved.')} />
                        {c.name}
                      </label>
                      <span className="text-xs text-gray-500">{row.learned[c.id] ?? 0} of {row.students} learned</span>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </section>
        );
      })}
    </Frame>
  );
}
