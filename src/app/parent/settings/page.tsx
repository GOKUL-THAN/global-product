'use client';

import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import { formatDateTime } from '@/lib/dates';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface ContactUser {
  id: string;
  firstName: string;
  lastName: string;
  role: string;
}

interface MessageItem {
  id: string;
  subject: string;
  body: string;
  createdAt: string;
  sender: { firstName: string; lastName: string; role: string };
  receiver: { firstName: string; lastName: string; role: string };
}

export default function ParentSettingsPage() {
  const [contacts, setContacts] = useState<ContactUser[]>([]);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [receiverId, setReceiverId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [notice, setNotice] = useState<NoticeState>(null);
  const [sending, setSending] = useState(false);

  const load = async () => {
    const res = await apiRequest<{ contacts: ContactUser[]; messages: MessageItem[] }>('/api/parent/messages');
    if (res.ok) {
      setContacts(res.data.contacts || []);
      setMessages(res.data.messages || []);
    } else setNotice({ type: 'error', message: res.error });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSending(true);
    const res = await apiRequest('/api/parent/messages', 'POST', { receiverId, subject, body });
    setSending(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: 'Message sent!' });
    setSubject('');
    setBody('');
    load();
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Messages</h1>
        <p className="text-sm text-gray-500 mt-1">Message your child&apos;s teachers or academic administrators directly.</p>
      </div>

      <form onSubmit={sendMessage} className="card p-6 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900">Send a Message to Faculty / Admin</h2>
        <Notice notice={notice} />
        <select aria-label="Recipient" required value={receiverId} onChange={(e) => setReceiverId(e.target.value)} className="input-field py-2 text-sm">
          <option value="">Select recipient...</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>{c.firstName} {c.lastName} ({c.role.replace(/_/g, ' ')})</option>
          ))}
        </select>
        <input aria-label="Subject" required minLength={2} maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="input-field py-2 text-sm" />
        <textarea aria-label="Write your message" required minLength={2} maxLength={5000} rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write your message..." className="input-field text-sm" />
        <button type="submit" disabled={sending} className="btn-primary text-xs px-5 py-2.5"><Send className="w-3.5 h-3.5" /> {sending ? 'Sending...' : 'Send Message'}</button>
      </form>

      <div className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900">Message History</h2>
        {messages.length === 0 ? (
          <p className="text-xs text-gray-500">No messages exchanged yet.</p>
        ) : (
          <div className="space-y-2">
            {messages.map((m) => (
              <div key={m.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <p className="font-bold text-gray-900">{m.subject}</p>
                <p className="text-gray-500">From {m.sender.firstName} to {m.receiver.firstName} · {formatDateTime(m.createdAt)}</p>
                <p className="text-gray-700 mt-1 whitespace-pre-line">{m.body}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
