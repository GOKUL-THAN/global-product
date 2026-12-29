'use client';

import { useCallback, useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface Review { courseId: string; rating: number; comment: string | null; isApproved: boolean }
interface Data { courses: { id: string; title: string }[]; reviews: Review[] }

function CourseForm({ course, review, onSaved }: { course: { id: string; title: string }; review?: Review; onSaved: (n: NoticeState) => void }) {
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [comment, setComment] = useState(review?.comment ?? '');

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const res = await apiRequest('/api/reviews', 'POST', { courseId: course.id, rating, comment });
    onSaved(res.ok ? { type: 'success', message: 'Thank you. Your feedback was sent.' } : { type: 'error', message: res.error });
  };

  return (
    <form onSubmit={save} className="card space-y-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-gray-900">{course.title}</h2>
        {review && <span className="text-xs text-gray-500">{review.isApproved ? 'Published' : 'Waiting for review'}</span>}
      </div>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={rating === n}>
            <Star className={`h-6 w-6 ${n <= rating ? 'fill-amber-400 text-amber-500' : 'text-gray-300'}`} />
          </button>
        ))}
      </div>
      <textarea rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What helped, and what could be better?" aria-label="Comment" className="input-field text-sm" />
      <button type="submit" disabled={!rating} className="btn-primary px-4 py-2 text-xs disabled:opacity-40">Send feedback</button>
    </form>
  );
}

export default function StudentFeedback() {
  const [data, setData] = useState<Data | null>(null);
  const [notice, setNotice] = useState<NoticeState>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<Data>('/api/reviews');
    if (res.ok) setData(res.data);
    else setNotice({ type: 'error', message: res.error });
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-display font-bold text-gray-900">Course Feedback</h1>
      <Notice notice={notice} />
      {data && !data.courses.length && <p className="card p-8 text-center text-sm text-gray-500">Enrol in a course to rate it.</p>}
      {data?.courses.map((course) => (
        <CourseForm key={course.id} course={course} review={data.reviews.find((r) => r.courseId === course.id)} onSaved={(n) => { setNotice(n); load(); }} />
      ))}
    </div>
  );
}
