'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { useMe } from '@/lib/me';
import { Modal, btn, btn2, errMsg, inputCls } from '@/components/ui';

type Folder = 'INBOX' | 'SENT' | 'DRAFTS' | 'ARCHIVE' | 'TRASH';

interface MailStatus {
  externalDelivery: boolean;
  unread: number;
  people: { email: string; name: string }[];
}

interface MailListItem {
  id: string;
  folder: Folder;
  isRead: boolean;
  isStarred: boolean;
  subject: string;
  from: string;
  to: string[];
  at: string;
}

interface MailDetail {
  id: string;
  folder: Folder;
  inbound: boolean;
  isRead: boolean;
  isStarred: boolean;
  from: { name?: string; email?: string };
  to: string[];
  cc: string[];
  bcc?: string[];
  subject: string;
  body: string;
  at: string;
  deliveries?: { email: string; status: string; error?: string | null }[];
}

const FOLDERS: { key: Folder; label: string }[] = [
  { key: 'INBOX', label: 'Inbox' },
  { key: 'SENT', label: 'Sent' },
  { key: 'DRAFTS', label: 'Drafts' },
  { key: 'ARCHIVE', label: 'Archive' },
  { key: 'TRASH', label: 'Trash' },
];

const parseEmails = (raw: string) =>
  raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export default function MailPage() {
  const me = useMe();
  const canWrite = me.permissions.includes('mail.write');

  const [status, setStatus] = useState<MailStatus | null>(null);
  const [folder, setFolder] = useState<Folder>('INBOX');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<MailListItem[] | null>(null);
  const [selected, setSelected] = useState<MailDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');

  // Compose / Draft modal state
  const [compose, setCompose] = useState<{
    draftId?: string;
    replyToId?: string;
    to: string;
    cc: string;
    bcc: string;
    subject: string;
    body: string;
  } | null>(null);
  const [sendErr, setSendErr] = useState('');
  const [sending, setSending] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await api<MailStatus>('/mail/status'));
    } catch { /* ignore */ }
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const qs = new URLSearchParams({ folder, page: String(page), pageSize: '25' });
      if (q.trim()) qs.set('q', q.trim());
      const res = await api<{ total: number; items: MailListItem[] }>(`/mail/messages?${qs}`);
      setItems(res.items);
      setTotal(res.total);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [folder, page, q]);

  useEffect(() => { loadStatus(); }, [loadStatus]);
  useEffect(() => { loadList(); }, [loadList]);

  async function openMessage(id: string) {
    setErr('');
    try {
      const d = await api<MailDetail>(`/mail/messages/${id}`);
      if (d.folder === 'DRAFTS' && canWrite) {
        setCompose({
          draftId: d.id,
          to: d.to.join(', '),
          cc: d.cc.join(', '),
          bcc: (d.bcc ?? []).join(', '),
          subject: d.subject,
          body: d.body,
        });
        return;
      }
      setSelected(d);
      setItems((prev) => prev ? prev.map((it) => (it.id === id ? { ...it, isRead: true } : it)) : prev);
      loadStatus();
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  async function patchEntry(id: string, body: { isRead?: boolean; isStarred?: boolean; folder?: Folder }) {
    try {
      await api(`/mail/messages/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      if (body.folder && body.folder !== folder) {
        if (selected?.id === id) setSelected(null);
      } else if (selected?.id === id) {
        setSelected({ ...selected, ...body });
      }
      await Promise.all([loadList(), loadStatus()]);
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  async function deleteEntry(id: string) {
    if (folder === 'TRASH' && !confirm('Delete this message permanently?')) return;
    try {
      await api(`/mail/messages/${id}`, { method: 'DELETE' });
      if (selected?.id === id) setSelected(null);
      await Promise.all([loadList(), loadStatus()]);
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  async function retryDelivery(id: string) {
    try {
      await post(`/mail/messages/${id}/retry`);
      const d = await api<MailDetail>(`/mail/messages/${id}`);
      setSelected(d);
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  async function handleCompose(action: 'send' | 'draft') {
    if (!compose) return;
    setSendErr('');
    setNotice('');
    setSending(true);
    const payload = {
      to: parseEmails(compose.to),
      cc: parseEmails(compose.cc),
      bcc: parseEmails(compose.bcc),
      subject: compose.subject,
      body: compose.body,
      ...(compose.replyToId ? { replyToId: compose.replyToId } : {}),
    };
    try {
      if (action === 'draft') {
        if (compose.draftId) {
          await api(`/mail/drafts/${compose.draftId}`, { method: 'PUT', body: JSON.stringify(payload) });
        } else {
          await post('/mail/drafts', payload);
        }
      } else {
        if (compose.draftId) {
          await post(`/mail/drafts/${compose.draftId}/send`, payload);
        } else {
          await post('/mail/send', payload);
        }
      }
      setCompose(null);
      setNotice(action === 'draft' ? 'Draft saved' : 'Message sent');
      await Promise.all([loadList(), loadStatus()]);
    } catch (e) {
      setSendErr(errMsg(e));
    } finally {
      setSending(false);
    }
  }

  const pages = Math.max(1, Math.ceil(total / 25));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Global Mail</h1>
          <p className="text-xs text-slate-500">
            {status?.externalDelivery
              ? 'Internal & external SMTP delivery enabled'
              : 'Internal organization mail (configure SMTP_* on server for external delivery)'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="search"
            placeholder="Search mail…"
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            className="w-56 rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {canWrite && (
            <button
              className={btn}
              onClick={() => { setSendErr(''); setCompose({ to: '', cc: '', bcc: '', subject: '', body: '' }); }}
            >
              Compose
            </button>
          )}
        </div>
      </div>

      {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
      {err && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}

      <div className="grid gap-4 lg:grid-cols-[180px_1fr_1.4fr]">
        {/* Folders */}
        <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200 space-y-1 h-fit">
          {FOLDERS.map((f) => (
            <button
              key={f.key}
              onClick={() => { setFolder(f.key); setPage(1); setSelected(null); }}
              className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm ${
                folder === f.key ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>{f.label}</span>
              {f.key === 'INBOX' && (status?.unread ?? 0) > 0 && (
                <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs text-white">{status!.unread}</span>
              )}
            </button>
          ))}
        </div>

        {/* Message list */}
        <div className="rounded-lg bg-white ring-1 ring-slate-200 divide-y divide-slate-100 overflow-hidden">
          {loading && !items ? (
            <p className="p-6 text-center text-sm text-slate-500">Loading…</p>
          ) : !items?.length ? (
            <p className="p-6 text-center text-sm text-slate-500">No messages in {folder.toLowerCase()}</p>
          ) : (
            items.map((it) => (
              <div
                key={it.id}
                onClick={() => openMessage(it.id)}
                className={`cursor-pointer p-3 hover:bg-slate-50 ${selected?.id === it.id ? 'bg-indigo-50/60' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`truncate text-sm ${!it.isRead ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                    {folder === 'SENT' || folder === 'DRAFTS' ? `To: ${it.to.join(', ') || '(none)'}` : it.from}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      aria-label={it.isStarred ? 'Unstar' : 'Star'}
                      onClick={(e) => { e.stopPropagation(); patchEntry(it.id, { isStarred: !it.isStarred }); }}
                      className={`text-sm ${it.isStarred ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}`}
                    >
                      ★
                    </button>
                    <span className="text-xs text-slate-400">{new Date(it.at).toLocaleDateString()}</span>
                  </div>
                </div>
                <p className={`truncate text-sm ${!it.isRead ? 'font-medium text-slate-900' : 'text-slate-600'}`}>
                  {it.subject || '(no subject)'}
                </p>
              </div>
            ))
          )}
          {total > 25 && (
            <div className="flex items-center justify-between bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} className={btn2}>Prev</button>
              <span>Page {page} / {pages}</span>
              <button disabled={page >= pages} onClick={() => setPage(page + 1)} className={btn2}>Next</button>
            </div>
          )}
        </div>

        {/* Reading pane */}
        <div className="rounded-lg bg-white p-5 ring-1 ring-slate-200 min-h-[360px]">
          {!selected ? (
            <p className="text-sm text-slate-500">Select a message to read.</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-lg font-semibold">{selected.subject || '(no subject)'}</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    From: <span className="font-medium text-slate-700">{selected.from.name}</span> &lt;{selected.from.email}&gt;
                  </p>
                  <p className="text-xs text-slate-500">To: {selected.to.join(', ') || '—'}</p>
                  {selected.cc.length > 0 && <p className="text-xs text-slate-500">Cc: {selected.cc.join(', ')}</p>}
                  {selected.bcc && selected.bcc.length > 0 && <p className="text-xs text-slate-500">Bcc: {selected.bcc.join(', ')}</p>}
                </div>
                <span className="text-xs text-slate-400">{new Date(selected.at).toLocaleString()}</span>
              </div>

              <div className="flex flex-wrap gap-2">
                {canWrite && selected.inbound && (
                  <button
                    className={btn}
                    onClick={() => {
                      setSendErr('');
                      setCompose({
                        replyToId: selected.id,
                        to: selected.from.email ?? '',
                        cc: '',
                        bcc: '',
                        subject: selected.subject.startsWith('Re:') ? selected.subject : `Re: ${selected.subject}`,
                        body: `\n\n--- On ${new Date(selected.at).toLocaleString()}, ${selected.from.name} wrote:\n${selected.body}`,
                      });
                    }}
                  >
                    Reply
                  </button>
                )}
                <button className={btn2} onClick={() => patchEntry(selected.id, { isRead: !selected.isRead })}>
                  Mark {selected.isRead ? 'unread' : 'read'}
                </button>
                {selected.folder !== 'ARCHIVE' && (
                  <button className={btn2} onClick={() => patchEntry(selected.id, { folder: 'ARCHIVE' })}>Archive</button>
                )}
                {selected.folder !== 'INBOX' && selected.inbound && (
                  <button className={btn2} onClick={() => patchEntry(selected.id, { folder: 'INBOX' })}>Move to Inbox</button>
                )}
                <button className="rounded-md border border-red-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50" onClick={() => deleteEntry(selected.id)}>
                  {selected.folder === 'TRASH' ? 'Delete forever' : 'Move to Trash'}
                </button>
              </div>

              <div className="whitespace-pre-wrap rounded-md bg-slate-50 p-4 text-sm text-slate-800">{selected.body || '(empty body)'}</div>

              {selected.deliveries && selected.deliveries.length > 0 && (
                <div className="border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase text-slate-500">External Delivery Status</h3>
                    {canWrite && selected.deliveries.some((d) => d.status === 'FAILED') && (
                      <button className={btn2} onClick={() => retryDelivery(selected.id)}>Retry failed</button>
                    )}
                  </div>
                  <ul className="mt-2 space-y-1 text-xs">
                    {selected.deliveries.map((d) => (
                      <li key={d.email} className="flex items-center justify-between">
                        <span>{d.email}</span>
                        <span className={d.status === 'FAILED' ? 'text-red-600' : d.status === 'SENT' ? 'text-emerald-600' : 'text-slate-500'}>
                          {d.status}{d.error ? ` — ${d.error}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {compose && (
        <Modal title={compose.draftId ? 'Edit Draft' : 'Compose Mail'} onClose={() => setCompose(null)}>
          <div className="space-y-3">
            {status && status.people.length > 0 && (
              <label className="block text-xs text-slate-500">
                Quick-add colleague
                <select
                  className={`${inputCls} mt-1`}
                  value=""
                  onChange={(e) => {
                    const email = e.target.value;
                    if (!email) return;
                    const existing = parseEmails(compose.to);
                    if (!existing.includes(email)) {
                      setCompose({ ...compose, to: [...existing, email].join(', ') });
                    }
                  }}
                >
                  <option value="">Select a colleague…</option>
                  {status.people.map((p) => (
                    <option key={p.email} value={p.email}>{p.name} ({p.email})</option>
                  ))}
                </select>
              </label>
            )}
            <label className="block text-sm">
              To (comma-separated)
              <input className={inputCls} value={compose.to} onChange={(e) => setCompose({ ...compose, to: e.target.value })} placeholder="colleague@acme-demo.test" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-sm">
                Cc
                <input className={inputCls} value={compose.cc} onChange={(e) => setCompose({ ...compose, cc: e.target.value })} />
              </label>
              <label className="block text-sm">
                Bcc
                <input className={inputCls} value={compose.bcc} onChange={(e) => setCompose({ ...compose, bcc: e.target.value })} />
              </label>
            </div>
            <label className="block text-sm">
              Subject
              <input className={inputCls} value={compose.subject} onChange={(e) => setCompose({ ...compose, subject: e.target.value })} />
            </label>
            <label className="block text-sm">
              Body
              <textarea rows={6} className={inputCls} value={compose.body} onChange={(e) => setCompose({ ...compose, body: e.target.value })} />
            </label>
            {sendErr && <p role="alert" className="text-sm text-red-600">{sendErr}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className={btn2} disabled={sending} onClick={() => handleCompose('draft')}>Save Draft</button>
              <button type="button" className={btn} disabled={sending} onClick={() => handleCompose('send')}>{sending ? 'Sending…' : 'Send'}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
