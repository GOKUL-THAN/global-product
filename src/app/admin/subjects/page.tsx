'use client';

import { adminFetch } from '@/lib/adminFetch';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';

interface SubjectRow {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  _count: { courses: number; questions: number };
  chapters: { id: string; name: string; number: number; topics: { id: string; name: string; number: number }[] }[];
}

export default function AdminSubjectsPage() {
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [subName, setSubName] = useState('');
  const [chapSubId, setChapSubId] = useState('');
  const [chapName, setChapName] = useState('');
  const [topicChapId, setTopicChapId] = useState('');
  const [topicName, setTopicName] = useState('');

  const load = async () => {
    const res = await fetch('/api/admin/subjects');
    if (res.ok) {
      const data = await res.json();
      setSubjects(data.subjects || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/subjects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'CREATE_SUBJECT', name: subName }),
    });
    if (res.ok) {
      setSubName('');
      load();
    }
  };

  const createChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/subjects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'CREATE_CHAPTER', subjectId: chapSubId, name: chapName }),
    });
    if (res.ok) {
      setChapName('');
      load();
    }
  };

  const createTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/subjects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'CREATE_TOPIC', chapterId: topicChapId, name: topicName }),
    });
    if (res.ok) {
      setTopicName('');
      load();
    }
  };

  const toggleActive = async (id: string, isActive: boolean) => {
    await adminFetch('/api/admin/subjects', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, isActive: !isActive }),
    });
    load();
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Subject &amp; Curriculum Hierarchy</h1>
        <p className="text-sm text-gray-500 mt-1">Manage subjects, chapters, and topics across all boards.</p>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <form onSubmit={createSubject} className="card p-4 space-y-2.5">
          <h2 className="font-bold text-xs uppercase text-gray-600">Add Subject</h2>
          <input required value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="Subject name" className="input-field py-2 text-sm" />
          <button type="submit" className="btn-primary w-full py-2 text-xs"><Plus className="w-3.5 h-3.5" /> Add Subject</button>
        </form>

        <form onSubmit={createChapter} className="card p-4 space-y-2.5">
          <h2 className="font-bold text-xs uppercase text-gray-600">Add Chapter</h2>
          <select required value={chapSubId} onChange={(e) => setChapSubId(e.target.value)} className="input-field py-2 text-sm">
            <option value="">Select subject...</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input required value={chapName} onChange={(e) => setChapName(e.target.value)} placeholder="Chapter name" className="input-field py-2 text-sm" />
          <button type="submit" className="btn-primary w-full py-2 text-xs"><Plus className="w-3.5 h-3.5" /> Add Chapter</button>
        </form>

        <form onSubmit={createTopic} className="card p-4 space-y-2.5">
          <h2 className="font-bold text-xs uppercase text-gray-600">Add Topic</h2>
          <select required value={topicChapId} onChange={(e) => setTopicChapId(e.target.value)} className="input-field py-2 text-sm">
            <option value="">Select chapter...</option>
            {subjects.flatMap((s) => s.chapters.map((c) => (
              <option key={c.id} value={c.id}>{s.name} — {c.number}. {c.name}</option>
            )))}
          </select>
          <input required value={topicName} onChange={(e) => setTopicName(e.target.value)} placeholder="Topic name" className="input-field py-2 text-sm" />
          <button type="submit" className="btn-primary w-full py-2 text-xs"><Plus className="w-3.5 h-3.5" /> Add Topic</button>
        </form>
      </div>

      <div className="space-y-3">
        {subjects.map((s) => (
          <div key={s.id} className="card p-5 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-gray-900">{s.name}</h3>
                <p className="text-xs text-gray-500">/{s.slug} · {s.chapters.length} chapters · {s._count.courses} courses · {s._count.questions} questions</p>
              </div>
              <button
                type="button"
                onClick={() => toggleActive(s.id, s.isActive)}
                className={`text-xs font-semibold px-3 py-1 rounded-full ${s.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}
              >
                {s.isActive ? 'Active' : 'Inactive'}
              </button>
            </div>
            {s.chapters.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {s.chapters.map((c) => (
                  <span key={c.id} className="text-[11px] bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">
                    {c.number}. {c.name} ({c.topics.length} topics)
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
