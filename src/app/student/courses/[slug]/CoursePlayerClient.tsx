'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Circle, FileText, PlayCircle, Bookmark, Loader2, Award } from 'lucide-react';
import Link from 'next/link';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface LessonItem {
  id: string;
  title: string;
  number: number;
  content: string | null;
  videoUrl: string | null;
  duration: number | null;
  completed: boolean;
  resources: { id: string; title: string; fileUrl: string; fileType: string }[];
}

interface ModuleItem {
  id: string;
  title: string;
  number: number;
  lessons: LessonItem[];
}

/** YouTube and Vimeo page links refuse to load in a frame, so use their embed addresses. */
function toEmbedUrl(url: string): string {
  const youtube = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
  if (youtube) return `https://www.youtube.com/embed/${youtube[1]}`;
  const vimeo = url.match(/^https?:\/\/(?:www\.)?vimeo\.com\/(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;
  return /^https?:\/\//i.test(url) ? url : 'about:blank';
}

export default function CoursePlayerClient({
  courseTitle,
  modules: initialModules,
  initialProgress,
}: {
  courseTitle: string;
  modules: ModuleItem[];
  initialProgress: number;
}) {
  const [modules, setModules] = useState(initialModules);
  const allLessons = modules.flatMap((m) => m.lessons);
  const [activeLessonId, setActiveLessonId] = useState<string>(allLessons[0]?.id ?? '');
  const [progressPct, setProgressPct] = useState(Math.round(initialProgress));
  const [saving, setSaving] = useState(false);
  const [certIssued, setCertIssued] = useState(false);
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<NoticeState>(null);

  const activeLesson = allLessons.find((l) => l.id === activeLessonId) ?? allLessons[0];
  const bookmarked = !!activeLesson && bookmarkedIds.includes(activeLesson.id);

  useEffect(() => {
    apiRequest<{ bookmarks: { entityType: string; entityId: string }[] }>('/api/student/bookmarks').then((res) => {
      if (res.ok) setBookmarkedIds(res.data.bookmarks.filter((b) => b.entityType === 'LESSON').map((b) => b.entityId));
    });
  }, []);

  const markComplete = async (lesson: LessonItem) => {
    setSaving(true);
    setNotice(null);
    try {
      const nextCompleted = !lesson.completed;
      const res = await apiRequest('/api/student/progress', 'POST', { lessonId: lesson.id, completed: nextCompleted });
      if (!res.ok) {
        setNotice({ type: 'error', message: res.error });
      } else {
        const data = res.data;
        setModules((prev) =>
          prev.map((m) => ({
            ...m,
            lessons: m.lessons.map((l) =>
              l.id === lesson.id ? { ...l, completed: nextCompleted } : l
            ),
          }))
        );
        setProgressPct(Math.round(data.courseProgress ?? progressPct));
        if (data.certificateIssued) setCertIssued(true);
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleBookmark = async (lessonId: string) => {
    const res = await apiRequest('/api/student/bookmarks', 'POST', { entityType: 'LESSON', entityId: lessonId });
    if (res.ok) setBookmarkedIds((prev) => [...prev, lessonId]);
    else setNotice({ type: 'error', message: res.error });
  };

  if (!activeLesson) {
    return (
      <div className="card p-8 text-center text-gray-600">
        No published lessons are available in this course yet.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link href="/student/courses" className="text-xs font-semibold text-brand-700 hover:underline">
            ← Back to My Courses
          </Link>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-gray-900 mt-1">{courseTitle}</h1>
        </div>
        <div className="min-w-[200px]">
          <div className="flex justify-between text-xs font-semibold text-gray-600 mb-1">
            <span>Course Progress</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
            <div className="h-full bg-emerald-600 rounded-full transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      </div>

      <Notice notice={notice} />

      {certIssued && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-emerald-900 text-sm font-semibold">
            <Award className="w-5 h-5 text-emerald-600" />
            Congratulations! You completed 100% of this course and earned a certificate.
          </div>
          <Link href="/student/certificates" className="btn-primary text-xs px-4 py-2">
            View Certificate
          </Link>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-5">
          <div className="card p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase text-brand-700">Lesson {activeLesson.number}</p>
                <h2 className="text-xl font-display font-bold text-gray-900">{activeLesson.title}</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleBookmark(activeLesson.id)}
                  className="btn-secondary text-xs px-3 py-2"
                >
                  <Bookmark className="w-3.5 h-3.5" /> {bookmarked ? 'Bookmarked' : 'Bookmark'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => markComplete(activeLesson)}
                  className={`btn text-xs px-4 py-2 ${
                    activeLesson.completed
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-brand-600 text-white hover:bg-brand-700'
                  }`}
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : activeLesson.completed ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                    </>
                  ) : (
                    <>
                      <Circle className="w-3.5 h-3.5" /> Mark Complete
                    </>
                  )}
                </button>
              </div>
            </div>

            {activeLesson.videoUrl ? (
              <div className="aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
                <iframe
                  src={toEmbedUrl(activeLesson.videoUrl)}
                  title={activeLesson.title}
                  className="w-full h-full"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-5 flex items-center gap-3 text-sm text-slate-600">
                <PlayCircle className="w-5 h-5 text-brand-600 shrink-0" />
                <span>Read the structured study notes and download attached worksheets below.</span>
              </div>
            )}

            {activeLesson.content && (
              <div className="prose prose-sm max-w-none text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50/60 p-5 rounded-xl border border-slate-100">
                {activeLesson.content}
              </div>
            )}

            {activeLesson.resources.length > 0 && (
              <div>
                <h3 className="font-semibold text-sm text-gray-900 mb-2">Study Materials &amp; Downloads</h3>
                <div className="space-y-2">
                  {activeLesson.resources.map((res) => (
                    <a
                      key={res.id}
                      href={res.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:border-brand-300 text-sm text-slate-700"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <FileText className="w-4 h-4 text-brand-600" /> {res.title}
                      </span>
                      <span className="text-xs font-bold text-brand-700">{res.fileType} · Open</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <aside className="card p-4 h-fit space-y-4">
          <h3 className="font-display font-bold text-gray-900 text-sm px-2">Course Curriculum</h3>
          {modules.map((mod) => (
            <div key={mod.id} className="space-y-1">
              <p className="text-xs font-bold text-gray-500 uppercase px-2">
                Module {mod.number}: {mod.title}
              </p>
              {mod.lessons.map((lesson) => {
                const isActive = lesson.id === activeLesson.id;
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => {
                      setActiveLessonId(lesson.id);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-xs flex items-center gap-2.5 transition ${
                      isActive ? 'bg-brand-50 text-brand-800 font-semibold' : 'hover:bg-gray-50 text-gray-700'
                    }`}
                  >
                    {lesson.completed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-gray-300 shrink-0" />
                    )}
                    <span className="flex-1 truncate">{lesson.title}</span>
                    {lesson.duration && <span className="text-[10px] text-gray-400">{lesson.duration}m</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
