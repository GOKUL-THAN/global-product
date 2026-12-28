'use client';

import { adminFetch } from '@/lib/adminFetch';
import { useEffect, useState } from 'react';
import { Plus, BookOpen } from 'lucide-react';

interface AdminCourse {
  id: string;
  title: string;
  slug: string;
  status: string;
  price: number;
  isFree: boolean;
  isFeatured: boolean;
  subject: { name: string } | null;
}

export default function AdminCoursesPage() {
  const [courses, setCourses] = useState<AdminCourse[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priceInr, setPriceInr] = useState(0);
  const [isFree, setIsFree] = useState(true);

  const load = async () => {
    const res = await fetch('/api/admin/courses');
    if (res.ok) {
      const data = await res.json();
      setCourses(data.courses || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const res = await adminFetch('/api/admin/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        slug: `${slug}-${Date.now().toString().slice(-4)}`,
        description: description || title,
        shortDescription: description.slice(0, 140),
        price: isFree ? 0 : Math.round(priceInr * 100),
        isFree,
        status: 'DRAFT',
      }),
    });
    if (res.ok) {
      setTitle('');
      setDescription('');
      setPriceInr(0);
      load();
    }
  };

  const updateStatus = async (id: string, status: string) => {
    await adminFetch(`/api/admin/courses/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    load();
  };

  const toggleFeatured = async (id: string, isFeatured: boolean) => {
    await adminFetch(`/api/admin/courses/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isFeatured: !isFeatured }),
    });
    load();
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Course Management</h1>
        <p className="text-sm text-gray-500 mt-1">Create, publish, feature, and archive academy courses.</p>
      </div>

      <form onSubmit={createCourse} className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-brand-600" /> Create New Course
        </h2>
        <div className="grid sm:grid-cols-4 gap-3">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Course title" className="input-field py-2 text-sm sm:col-span-2" />
          <label className="flex items-center gap-2 text-xs font-medium text-gray-700 px-3 border border-gray-200 rounded-xl">
            <input type="checkbox" checked={isFree} onChange={(e) => setIsFree(e.target.checked)} />
            Free Course
          </label>
          {!isFree && (
            <input type="number" min={0} value={priceInr} onChange={(e) => setPriceInr(Number(e.target.value))} placeholder="Fee (INR)" className="input-field py-2 text-sm" />
          )}
        </div>
        <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Course description..." className="input-field py-2 text-sm" />
        <button type="submit" className="btn-primary text-xs px-4 py-2"><Plus className="w-4 h-4" /> Create Course</button>
      </form>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Course</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Subject</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Fee</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {courses.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{c.title}</p>
                    <p className="text-xs text-gray-400">/{c.slug}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">{c.subject?.name || '—'}</td>
                  <td className="px-4 py-3 text-xs font-semibold">{c.isFree ? 'Free' : `₹${(c.price / 100).toFixed(0)}`}</td>
                  <td className="px-4 py-3">
                    <select
                      value={c.status}
                      onChange={(e) => updateStatus(c.id, e.target.value)}
                      className="rounded-lg border border-gray-200 px-2 py-1 text-xs"
                    >
                      <option value="DRAFT">DRAFT</option>
                      <option value="REVIEW">REVIEW</option>
                      <option value="PUBLISHED">PUBLISHED</option>
                      <option value="ARCHIVED">ARCHIVED</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleFeatured(c.id, c.isFeatured)}
                      className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                        c.isFeatured ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-white border-gray-200 text-gray-600'
                      }`}
                    >
                      {c.isFeatured ? '★ Featured' : 'Feature'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
