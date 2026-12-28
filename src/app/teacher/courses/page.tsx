'use client';

import { useEffect, useState } from 'react';
import { BookOpen, Plus, Loader2 } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface CourseItem {
  id: string;
  title: string;
  slug: string;
  status: string;
  _count: { enrolments: number };
  modules: {
    id: string;
    title: string;
    number: number;
    lessons: { id: string; title: string; number: number; duration: number | null; isPublished: boolean }[];
  }[];
}

export default function TeacherCoursesPage() {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modCourseId, setModCourseId] = useState('');
  const [modTitle, setModTitle] = useState('');
  const [lessonModId, setLessonModId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonContent, setLessonContent] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [resourceUrl, setResourceUrl] = useState('');
  const [notice, setNotice] = useState<NoticeState>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const res = await apiRequest<{ courses: CourseItem[] }>('/api/teacher/courses');
    if (res.ok) setCourses(res.data.courses || []);
    else setNotice({ type: 'error', message: res.error });
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const addModule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const res = await apiRequest('/api/teacher/courses', 'POST', { action: 'CREATE_MODULE', courseId: modCourseId, title: modTitle });
    setSaving(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: 'Module added.' });
    setModTitle('');
    load();
  };

  const addLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const res = await apiRequest('/api/teacher/courses', 'POST', {
      action: 'CREATE_LESSON',
      moduleId: lessonModId,
      title: lessonTitle,
      content: lessonContent,
      videoUrl,
      resourceUrl,
      isPublished: true,
    });
    setSaving(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: 'Lesson published.' });
    setLessonTitle('');
    setLessonContent('');
    setVideoUrl('');
    setResourceUrl('');
    load();
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Courses &amp; Lesson Builder</h1>
        <p className="text-sm text-gray-500 mt-1">Manage course modules, video lessons, study notes, and PDF resources.</p>
      </div>

      <Notice notice={notice} />
      {!loading && courses.length === 0 && (
        <div className="card p-5 text-sm text-gray-600">No courses are assigned to you yet. Ask the academic team to assign one.</div>
      )}

      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={addModule} className="card p-5 space-y-3">
          <h2 className="font-display font-bold text-sm text-gray-900">Add Course Module</h2>
          <select aria-label="Course" required value={modCourseId} onChange={(e) => setModCourseId(e.target.value)} className="input-field py-2 text-sm">
            <option value="">Select course...</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <input aria-label="Module title" required minLength={2} maxLength={200} value={modTitle} onChange={(e) => setModTitle(e.target.value)} placeholder="Module title" className="input-field py-2 text-sm" />
          <button type="submit" disabled={saving} className="btn-primary text-xs px-4 py-2"><Plus className="w-3.5 h-3.5" /> Add Module</button>
        </form>

        <form onSubmit={addLesson} className="card p-5 space-y-3">
          <h2 className="font-display font-bold text-sm text-gray-900">Add Lesson to Module</h2>
          <select aria-label="Module" required value={lessonModId} onChange={(e) => setLessonModId(e.target.value)} className="input-field py-2 text-sm">
            <option value="">Select module...</option>
            {courses.flatMap((c) => c.modules.map((m) => (
              <option key={m.id} value={m.id}>{c.title} — Module {m.number}: {m.title}</option>
            )))}
          </select>
          <input aria-label="Lesson title" required minLength={2} maxLength={200} value={lessonTitle} onChange={(e) => setLessonTitle(e.target.value)} placeholder="Lesson title" className="input-field py-2 text-sm" />
          <input aria-label="Optional embed video URL" type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="Optional embed video URL" className="input-field py-2 text-sm" />
          <input aria-label="Optional PDF notes URL" type="url" value={resourceUrl} onChange={(e) => setResourceUrl(e.target.value)} placeholder="Optional PDF notes URL" className="input-field py-2 text-sm" />
          <textarea aria-label="Lesson notes / explanation" rows={2} value={lessonContent} onChange={(e) => setLessonContent(e.target.value)} placeholder="Lesson notes / explanation" className="input-field py-2 text-sm" />
          <button type="submit" disabled={saving} className="btn-primary text-xs px-4 py-2"><Plus className="w-3.5 h-3.5" /> Publish Lesson</button>
        </form>
      </div>

      {loading ? (
        <div className="card p-10 text-center"><Loader2 className="w-6 h-6 animate-spin text-brand-600 mx-auto" /></div>
      ) : (
        <div className="space-y-4">
          {courses.map((c) => (
            <div key={c.id} className="card p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-lg text-gray-900 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-brand-600" /> {c.title}
                </h3>
                <span className="text-xs text-gray-500">{c._count.enrolments} students · {c.status}</span>
              </div>
              {c.modules.map((m) => (
                <div key={m.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="font-semibold text-xs text-gray-900">Module {m.number}: {m.title}</p>
                  <ul className="mt-1 space-y-1 text-xs text-gray-600 ml-4 list-disc">
                    {m.lessons.map((l) => <li key={l.id}>{l.title} ({l.duration ?? 30}m)</li>)}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
