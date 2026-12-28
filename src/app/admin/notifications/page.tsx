'use client';

import { adminFetch } from '@/lib/adminFetch';
import { useState } from 'react';
import { Send, CheckCircle2 } from 'lucide-react';

export default function AdminNotificationsPage() {
  const [role, setRole] = useState('ALL');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [resultMsg, setResultMsg] = useState('');

  const broadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setResultMsg('');
    const res = await adminFetch('/api/admin/cms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'BROADCAST_NOTIFICATION', role, title, message, type: 'INFO' }),
    });
    const data = await res.json();
    if (res.ok) {
      setResultMsg(`Delivered in-app notification to ${data.count} user(s).`);
      setTitle('');
      setMessage('');
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Notifications &amp; Announcements</h1>
        <p className="text-sm text-gray-500 mt-1">Broadcast announcements to students, parents, faculty, or all active users.</p>
      </div>

      <form onSubmit={broadcast} className="card p-6 space-y-4">
        {resultMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {resultMsg}
          </div>
        )}
        <div className="grid sm:grid-cols-3 gap-3">
          <select value={role} onChange={(e) => setRole(e.target.value)} className="input-field py-2 text-sm">
            <option value="ALL">All Active Users</option>
            <option value="STUDENT">Students Only</option>
            <option value="PARENT">Parents Only</option>
            <option value="TEACHER">Faculty Only</option>
          </select>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Notification title" className="input-field py-2 text-sm sm:col-span-2" />
        </div>
        <textarea required rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Announcement message..." className="input-field text-sm" />
        <button type="submit" className="btn-primary px-6 py-2.5 text-sm">
          <Send className="w-4 h-4" /> Broadcast Notification
        </button>
      </form>
    </div>
  );
}
