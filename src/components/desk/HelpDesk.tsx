'use client';

import { useState } from 'react';
import { formatDateTime } from '@/lib/dates';
import { TICKET_CATEGORIES, type Ticket } from '@/lib/deskTypes';
import { Empty, Frame } from './Frame';
import { useDesk } from './useDesk';

interface Data { tickets: Ticket[]; staff: boolean }

function TicketCard({ ticket, busy, send }: { ticket: Ticket; busy: boolean; send: (body: object, done: string) => Promise<boolean> }) {
  const [reply, setReply] = useState('');
  return (
    <details className="card p-4 text-sm">
      <summary className="cursor-pointer font-bold text-gray-900">{ticket.subject} <span className="text-xs font-normal text-gray-500">{ticket.status} · {ticket.category} · {ticket.userName} ({ticket.role.toLowerCase()})</span></summary>
      <div className="mt-2 space-y-2">
        {ticket.messages.map((m, i) => (
          <div key={i} className={`rounded-xl p-3 ${m.staff ? 'bg-brand-50' : 'bg-slate-50'}`}>
            <p className="text-xs text-gray-500">{m.name}{m.staff && ' · academy'} · {formatDateTime(m.at)}</p>
            <p className="whitespace-pre-line text-gray-800">{m.body}</p>
          </div>
        ))}
        {ticket.status !== 'CLOSED' && (
          <form onSubmit={async (e) => { e.preventDefault(); if (await send({ action: 'REPLY', id: ticket.id, body: reply }, 'Sent.')) setReply(''); }} className="space-y-2">
            <textarea required minLength={2} maxLength={3000} rows={2} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply" aria-label="Reply" className="input-field" />
            <div className="flex gap-3">
              <button disabled={busy} className="btn-primary px-4 py-2 text-xs">Reply</button>
              <button type="button" onClick={() => window.confirm('Close this request?') && send({ action: 'CLOSE', id: ticket.id }, 'Closed.')} className="text-xs font-semibold text-gray-500 hover:underline">Close request</button>
            </div>
          </form>
        )}
      </div>
    </details>
  );
}

export default function HelpDesk() {
  const { data, notice, busy, send } = useDesk<Data>('/api/helpdesk');
  const [form, setForm] = useState({ category: TICKET_CATEGORIES[0], subject: '', body: '' });

  return (
    <Frame title="Help Desk" subtitle={data?.staff ? 'Requests and complaints from students, parents and teachers.' : 'Raise a problem with the academy and follow the reply.'} notice={notice} loading={!data}>
      {data && !data.staff && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await send({ action: 'CREATE', ...form }, 'Your request was sent.')) setForm({ ...form, subject: '', body: '' }); }} className="card space-y-3 p-4">
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} aria-label="Category" className="input-field">{TICKET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          <input required minLength={3} maxLength={150} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Subject" aria-label="Subject" className="input-field" />
          <textarea required minLength={3} maxLength={3000} rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Describe it" aria-label="Description" className="input-field" />
          <button disabled={busy} className="btn-primary px-4 py-2 text-sm">Send</button>
        </form>
      )}
      {!data?.tickets.length ? <Empty>No requests.</Empty> : data.tickets.map((t) => <TicketCard key={t.id} ticket={t} busy={busy} send={send} />)}
    </Frame>
  );
}
