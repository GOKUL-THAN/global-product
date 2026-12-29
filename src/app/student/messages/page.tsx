'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Mail, Send } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import { formatDateTime } from '@/lib/dates';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface Person { id: string; firstName: string; lastName: string; role: string }
interface MessageItem { id: string; subject: string; body: string; createdAt: string; sender: Person; receiver: Person }

const EMPTY = { receiverId: '', subject: '', body: '' };

export default function StudentMessagesPage() {
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [contacts, setContacts] = useState<Person[]>([]);
  const [userId, setUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<{ messages: MessageItem[]; contacts: Person[]; userId: string }>('/api/student/messages');
    if (res.ok) {
      setMessages(res.data.messages);
      setContacts(res.data.contacts);
      setUserId(res.data.userId);
    } else setNotice({ type: 'error', message: res.error });
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    setNotice(null);
    const res = await apiRequest('/api/student/messages', 'POST', form);
    setSending(false);
    if (!res.ok) return setNotice({ type: 'error', message: res.error });
    setNotice({ type: 'success', message: 'Message sent.' });
    setForm(EMPTY);
    load();
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Messages</h1>
        <p className="mt-1 text-sm text-gray-500">Write to your teachers and the academic office. The academy can review messages.</p>
      </div>

      <Notice notice={notice} />

      <form onSubmit={send} className="card space-y-3 p-4">
        <label className="block text-sm font-medium text-gray-700">To
          <select required value={form.receiverId} onChange={(e) => setForm({ ...form, receiverId: e.target.value })} className="input-field mt-1">
            <option value="">Choose a teacher</option>
            {contacts.map((c) => <option key={c.id} value={c.id}>{c.firstName} {c.lastName} ({c.role.replace(/_/g, ' ').toLowerCase()})</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-700">Subject
          <input required minLength={2} maxLength={200} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="input-field mt-1" />
        </label>
        <label className="block text-sm font-medium text-gray-700">Message
          <textarea required minLength={2} maxLength={5000} rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="input-field mt-1" />
        </label>
        <button type="submit" disabled={sending} className="btn-primary px-4 py-2 text-sm"><Send className="h-4 w-4" /> {sending ? 'Sending...' : 'Send'}</button>
      </form>

      {loading ? (
        <div className="card p-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-600" /></div>
      ) : messages.length === 0 ? (
        <div className="card p-10 text-center text-gray-500"><Mail className="mx-auto mb-3 h-10 w-10 text-brand-600" />No messages yet.</div>
      ) : (
        <div className="space-y-3">
          {messages.map((m) => {
            const incoming = m.receiver.id === userId;
            const other = incoming ? m.sender : m.receiver;
            return (
              <div key={m.id} className="card space-y-1 p-4 text-sm">
                <p className="font-bold text-gray-900">{m.subject}</p>
                <p className="text-xs text-gray-500">{incoming ? 'From' : 'To'} {other.firstName} {other.lastName} · {formatDateTime(m.createdAt)}</p>
                <p className="whitespace-pre-line text-gray-700">{m.body}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
