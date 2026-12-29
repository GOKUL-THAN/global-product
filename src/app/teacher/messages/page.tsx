'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Mail, Send } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import { formatDateTime } from '@/lib/dates';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';

interface Person {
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
  sender: Person;
  receiver: Person;
}

export default function TeacherMessagesPage() {
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [userId, setUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [replyTo, setReplyTo] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<{ messages: MessageItem[]; userId: string }>('/api/teacher/messages');
    if (res.ok) {
      setMessages(res.data.messages);
      setUserId(res.data.userId);
    } else setNotice({ type: 'error', message: res.error });
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const send = async (e: React.FormEvent, message: MessageItem) => {
    e.preventDefault();
    setSending(true);
    setNotice(null);
    const subject = message.subject.startsWith('Re: ') ? message.subject : `Re: ${message.subject}`.slice(0, 200);
    const res = await apiRequest('/api/teacher/messages', 'POST', { receiverId: message.sender.id, subject, body });
    setSending(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: 'Reply sent.' });
    setReplyTo('');
    setBody('');
    load();
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Messages</h1>
        <p className="text-sm text-gray-500 mt-1">Read messages from students and parents and reply to them.</p>
      </div>

      <Notice notice={notice} />

      {loading ? (
        <div className="card p-10 text-center"><Loader2 className="w-6 h-6 animate-spin text-brand-600 mx-auto" /></div>
      ) : messages.length === 0 ? (
        <div className="card p-10 text-center text-gray-500">
          <Mail className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
          No messages yet.
        </div>
      ) : (
        <div className="space-y-3">
          {messages.map((m) => {
            const incoming = m.receiver.id === userId;
            const other = incoming ? m.sender : m.receiver;
            return (
              <div key={m.id} className="card p-4 space-y-2 text-xs">
                <p className="font-bold text-sm text-gray-900">{m.subject}</p>
                <p className="text-gray-500">
                  {incoming ? 'From' : 'To'} {other.firstName} {other.lastName} ({other.role.replace(/_/g, ' ')}) · {formatDateTime(m.createdAt)}
                </p>
                <p className="text-gray-700 whitespace-pre-line">{m.body}</p>
                {incoming && (replyTo === m.id ? (
                  <form onSubmit={(e) => send(e, m)} className="space-y-2">
                    <textarea
                      required
                      minLength={2}
                      maxLength={5000}
                      rows={3}
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder="Write your reply..."
                      className="input-field text-sm"
                    />
                    <button type="submit" disabled={sending} className="btn-primary text-xs px-4 py-2">
                      <Send className="w-3.5 h-3.5" /> {sending ? 'Sending...' : 'Send Reply'}
                    </button>
                  </form>
                ) : (
                  <button type="button" onClick={() => { setReplyTo(m.id); setBody(''); }} className="font-semibold text-brand-700 hover:underline">
                    Reply
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
