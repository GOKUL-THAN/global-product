'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

export default function TeacherProfilePage() {
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    qualification: '',
    experience: '',
    subjects: '',
    bio: '',
  });
  const [original, setOriginal] = useState({ qualification: '', experience: '', subjects: '' });
  const [needsApproval, setNeedsApproval] = useState(true);
  const [pending, setPending] = useState<{ id: string; summary: string }[]>([]);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadPending = async () => {
    const res = await apiRequest<{ requests: { id: string; summary: string; status: string }[] }>('/api/teacher/change-requests');
    if (res.ok) setPending(res.data.requests.filter((r) => r.status === 'PENDING'));
  };

  useEffect(() => {
    loadPending();
    apiRequest('/api/teacher/profile').then((res) => {
        if (!res.ok) {
          setNotice({ type: 'error', message: res.error });
          return;
        }
        const d = res.data;
        if (d.teacher) {
          setLoaded(true);
          setNeedsApproval(d.needsApproval);
          setOriginal({
            qualification: d.teacher.qualification || '',
            experience: d.teacher.experience || '',
            subjects: (d.teacher.subjects || []).join(', '),
          });
          setForm({
            firstName: d.teacher.user.firstName || '',
            lastName: d.teacher.user.lastName || '',
            phone: d.teacher.user.phone || '',
            qualification: d.teacher.qualification || '',
            experience: d.teacher.experience || '',
            subjects: (d.teacher.subjects || []).join(', '),
            bio: d.teacher.user.bio || '',
          });
        }
      });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSaving(true);

    const { qualification, experience, subjects, ...basics } = form;
    const toList = (value: string) => value.split(',').map((s) => s.trim()).filter(Boolean);
    const credentials = { qualification, experience, subjects: toList(subjects) };

    const res = await apiRequest('/api/teacher/profile', 'PATCH', needsApproval ? basics : { ...basics, ...credentials });
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      setSaving(false);
      return;
    }

    let message = 'Profile saved.';
    const changed = qualification !== original.qualification || experience !== original.experience || subjects !== original.subjects;
    if (needsApproval && changed) {
      const request = await apiRequest('/api/teacher/change-requests', 'POST', {
        summary: 'Update to qualification, experience or subjects',
        ...credentials,
      });
      if (!request.ok) {
        setNotice({ type: 'error', message: request.error });
        setSaving(false);
        return;
      }
      setOriginal({ qualification, experience, subjects });
      message = 'Profile saved. Qualification, experience and subject changes were sent to an admin for approval.';
      loadPending();
    }
    setNotice({ type: 'success', message });
    setSaving(false);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Faculty Profile</h1>
        <p className="text-sm text-gray-500 mt-1">Manage your academic credentials and subject expertise.</p>
      </div>

      <form onSubmit={save} className="card p-6 space-y-4">
        <Notice notice={notice} />
        {pending.length > 0 && (
          <p className="text-xs text-amber-800 bg-amber-50 rounded-xl px-4 py-3">
            {pending.length} change(s) waiting for admin approval.
          </p>
        )}
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">First name</span>
            <input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="input-field py-2 text-sm" />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">Last name</span>
            <input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="input-field py-2 text-sm" />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">Phone</span>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input-field py-2 text-sm" />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">Qualification</span>
            <input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} placeholder="e.g. M.Sc. Physics" className="input-field py-2 text-sm" />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">Experience</span>
            <input value={form.experience} onChange={(e) => setForm({ ...form, experience: e.target.value })} className="input-field py-2 text-sm" />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">Subjects (comma-separated)</span>
            <input value={form.subjects} onChange={(e) => setForm({ ...form, subjects: e.target.value })} className="input-field py-2 text-sm" />
          </label>
        </div>
        <label className="block">
          <span className="block text-xs font-semibold text-gray-600 mb-1">Faculty bio</span>
          <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className="input-field text-sm" />
        </label>
        {needsApproval && <p className="text-xs text-gray-500">Qualification, experience and subjects take effect after admin approval.</p>}
        <button type="submit" disabled={!loaded || saving} className="btn-primary px-6 py-2.5 text-sm disabled:opacity-40">
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </form>
    </div>
  );
}
