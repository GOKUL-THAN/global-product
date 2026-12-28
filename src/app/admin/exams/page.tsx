'use client';

import { adminFetch } from '@/lib/adminFetch';
import { useEffect, useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';

interface ExamItem {
  id: string;
  name: string;
  shortName: string;
  category: string;
  conductingAuth: string | null;
  academicYear: string | null;
  status: string;
  reviewedBy: string | null;
  lastVerified: string | null;
}

export default function AdminExamsPage() {
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [form, setForm] = useState({
    name: '',
    shortName: '',
    category: 'ENGINEERING',
    conductingAuth: '',
    officialWebsite: '',
    academicYear: '2026-27',
  });

  const load = async () => {
    const res = await fetch('/api/admin/exams');
    if (res.ok) {
      const data = await res.json();
      setExams(data.exams || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/exams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, verifyNow: true }),
    });
    if (res.ok) {
      setForm({ name: '', shortName: '', category: 'ENGINEERING', conductingAuth: '', officialWebsite: '', academicYear: '2026-27' });
      load();
    }
  };

  const verifyExam = async (id: string, status?: string) => {
    await adminFetch('/api/admin/exams', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, verifyNow: true, ...(status ? { status } : {}) }),
    });
    load();
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Exam Catalogue &amp; Verification Workflow</h1>
        <p className="text-sm text-gray-500 mt-1">Maintain verified official exam cycles, dates, and conducting authorities.</p>
      </div>

      <form onSubmit={createExam} className="card p-5 grid sm:grid-cols-3 gap-3">
        <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Full exam name" className="input-field py-2 text-sm" />
        <input required value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value })} placeholder="Short name (e.g. JEE Main)" className="input-field py-2 text-sm" />
        <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input-field py-2 text-sm">
          {['ENGINEERING', 'MEDICAL', 'UNIVERSITY', 'OLYMPIAD', 'PROFESSIONAL'].map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input value={form.conductingAuth} onChange={(e) => setForm({ ...form, conductingAuth: e.target.value })} placeholder="Conducting authority (e.g. NTA)" className="input-field py-2 text-sm" />
        <input type="url" value={form.officialWebsite} onChange={(e) => setForm({ ...form, officialWebsite: e.target.value })} placeholder="Official website URL" className="input-field py-2 text-sm" />
        <button type="submit" className="btn-primary py-2 text-xs"><Plus className="w-4 h-4" /> Add Verified Exam</button>
      </form>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-xs text-gray-500 uppercase">
                <th className="text-left px-4 py-3">Exam</th>
                <th className="text-left px-4 py-3">Category / Year</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-xs">
              {exams.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3">
                    <p className="font-bold text-gray-900">{e.shortName}</p>
                    <p className="text-gray-400">{e.name}</p>
                  </td>
                  <td className="px-4 py-3">{e.category} · {e.academicYear || '2026-27'}</td>
                  <td className="px-4 py-3">
                    <select
                      value={e.status}
                      onChange={(ev) => verifyExam(e.id, ev.target.value)}
                      className="rounded-lg border border-gray-200 px-2 py-1 text-xs"
                    >
                      {['UPCOMING', 'APPLICATIONS_OPEN', 'CLOSED', 'COMPLETED', 'RESULTS', 'ARCHIVED'].map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => verifyExam(e.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {e.lastVerified ? `Verified ${new Date(e.lastVerified).toLocaleDateString('en-IN')}` : 'Mark Verified'}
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
