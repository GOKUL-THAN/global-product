'use client';
import { richHtml } from '@/lib/rich';
import { useCallback, useEffect, useState, useRef } from 'react';
import { api, post, upload } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { useMe } from '@/lib/me';
import { Modal, btn, btn2, errMsg, inputCls, btnDanger, card, Empty, ErrorNote, Loading } from '@/components/ui';

type Folder = 'INBOX' | 'SENT' | 'DRAFTS' | 'ARCHIVE' | 'TRASH';

interface MailStatus {
  externalDelivery: boolean;
  unread: number;
  signature: string;
  labels: string[];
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
  html: string;
  labels: string[];
  attachments: { id: string; name: string; sizeBytes: number }[];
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
    files?: { id: string; name: string }[];
  } | null>(null);
  const [label, setLabel] = useState('');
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
      if (label) qs.set('label', label);
      const res = await api<{ total: number; items: MailListItem[] }>(`/mail/messages?${qs}`);
      setItems(res.items);
      setTotal(res.total);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [folder, page, q, label]);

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
          files: d.attachments,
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

  const bodyRef = useRef<HTMLTextAreaElement>(null);
  /** Wraps the selected text in the markers the mail formatter understands. */
  const format = (before: string, after: string) => {
    const el = bodyRef.current; if (!el || !compose) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    setCompose({ ...compose, body: value.slice(0, a) + before + value.slice(a, b) + after + value.slice(b) });
    el.focus();
  };
  const draftFields = () => ({ to: parseEmails(compose!.to), cc: parseEmails(compose!.cc), bcc: parseEmails(compose!.bcc), subject: compose!.subject, body: compose!.body });

  /** Files hang on a saved draft, so one is saved first. */
  async function attach(file: File) {
    if (!compose) return;
    setSendErr('');
    try {
      const draftId = compose.draftId ?? (await post('/mail/drafts', { ...draftFields(), ...(compose.replyToId ? { replyToId: compose.replyToId } : {}) })).id;
      const fd = new FormData(); fd.set('file', file);
      const added = await upload(`/mail/drafts/${draftId}/attachments`, fd);
      setCompose((c) => c && { ...c, draftId, files: [...(c.files ?? []), added] });
    } catch (e) { setSendErr(errMsg(e)); }
  }
  async function detach(fileId: string) {
    try { await api(`/mail/drafts/${compose!.draftId}/attachments/${fileId}`, { method: 'DELETE' }); setCompose((c) => c && { ...c, files: c.files?.filter((f) => f.id !== fileId) }); }
    catch (e) { setSendErr(errMsg(e)); }
  }
  async function editSignature() {
    const text = prompt('Signature added to new messages', status?.signature ?? '');
    if (text === null) return;
    try { await api('/mail/signature', { method: 'PUT', body: JSON.stringify({ text }) }); await loadStatus(); } catch (e) { setErr(errMsg(e)); }
  }
  async function editLabels() {
    if (!selected) return;
    const text = prompt('Labels, separated by commas', selected.labels.join(', '));
    if (text === null) return;
    try {
      const r = await api(`/mail/messages/${selected.id}/labels`, { method: 'PUT', body: JSON.stringify({ labels: text.split(',').map((s) => s.trim()).filter(Boolean) }) });
      setSelected({ ...selected, labels: r.labels });
      await Promise.all([loadList(), loadStatus()]);
    } catch (e) { setErr(errMsg(e)); }
  }
  const sig = () => (status?.signature ? `\n\n${status.signature}` : '');

  const pages = Math.max(1, Math.ceil(total / 25));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Global Mail</h1>
          <p className="text-xs text-faint">
            {status?.externalDelivery
              ? 'Internal & external SMTP delivery enabled'
              : 'Internal organization mail (configure SMTP_* on server for external delivery)'}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <input
            type="search"
            aria-label="Search mail"
            placeholder="Search mail…"
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            className={`${inputCls} sm:!w-56`}
          />
          {canWrite && <button className={btn2} onClick={editSignature}>Signature</button>}
          {canWrite && (
            <button
              className={btn}
              onClick={() => { setSendErr(''); setCompose({ to: '', cc: '', bcc: '', subject: '', body: sig() }); }}
            >
              Compose
            </button>
          )}
        </div>
      </div>

      {notice && <p role="status" className="text-sm text-success">{notice}</p>}
      {err && <div className="rounded-md bg-danger-soft px-3 py-2"><ErrorNote>{err}</ErrorNote></div>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[180px_minmax(0,1fr)_minmax(0,1.4fr)]">
        {/* Folders */}
        <div className={`${card} p-2 space-y-1 h-fit`}>
          {FOLDERS.map((f) => (
            <button
              key={f.key}
              aria-current={folder === f.key && !label ? 'true' : undefined}
              onClick={() => { setFolder(f.key); setLabel(''); setPage(1); setSelected(null); }}
              className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm ${
                folder === f.key ? 'bg-accent-soft font-medium text-accent-text' : 'text-fg hover:bg-subtle'
              }`}
            >
              <span>{f.label}</span>
              {f.key === 'INBOX' && (status?.unread ?? 0) > 0 && (
                <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-fg">{status!.unread}</span>
              )}
            </button>
          ))}
          {!!status?.labels?.length && <p className="px-3 pt-3 text-xs uppercase text-faint">Labels</p>}
          {status?.labels?.map((l) => <button key={l} aria-current={label === l ? 'true' : undefined} onClick={() => { setLabel(l); setPage(1); setSelected(null); }} className={`block w-full truncate rounded-md px-3 py-1.5 text-start text-sm ${label === l ? 'bg-accent-soft font-medium text-accent-text' : 'text-fg hover:bg-subtle'}`}>{l}</button>)}
        </div>

        {/* Message list */}
        <div className={`${card} divide-y divide-line overflow-hidden`}>
          {loading && !items ? (
            <Loading />
          ) : !items?.length ? (
            <Empty>No messages in {folder.toLowerCase()}</Empty>
          ) : (
            items.map((it) => (
              <div
                key={it.id}
                onClick={() => openMessage(it.id)}
                className={`cursor-pointer p-3 hover:bg-subtle ${selected?.id === it.id ? 'bg-accent-soft' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`truncate text-sm ${!it.isRead ? 'font-semibold text-fg' : 'text-fg'}`}>
                    {folder === 'SENT' || folder === 'DRAFTS' ? `To: ${it.to.join(', ') || '(none)'}` : it.from}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      aria-label={it.isStarred ? 'Unstar' : 'Star'}
                      onClick={(e) => { e.stopPropagation(); patchEntry(it.id, { isStarred: !it.isStarred }); }}
                      className={`text-sm ${it.isStarred ? 'text-amber-500' : 'text-faint hover:text-amber-500'}`}
                    >
                      ★
                    </button>
                    <span className="text-xs text-faint">{new Date(it.at).toLocaleDateString()}</span>
                  </div>
                </div>
                <p className={`text-sm ${!it.isRead ? 'font-medium text-fg' : 'text-muted'}`}>
                  {/* The keyboard way in: its click bubbles to the row. */}
                  <button type="button" className="block w-full truncate text-start">{it.subject || '(no subject)'}</button>
                </p>
              </div>
            ))
          )}
          {total > 25 && (
            <div className="flex items-center justify-between bg-subtle px-3 py-2 text-xs text-muted">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} className={btn2}>Prev</button>
              <span>Page {page} / {pages}</span>
              <button disabled={page >= pages} onClick={() => setPage(page + 1)} className={btn2}>Next</button>
            </div>
          )}
        </div>

        {/* Reading pane */}
        <div className={`${card} p-5 min-h-[360px]`}>
          {!selected ? (
            <p className="text-sm text-faint">Select a message to read.</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
                <div className="min-w-0 break-words">
                  <h2 className="text-lg font-semibold">{selected.subject || '(no subject)'}</h2>
                  <p className="text-xs text-faint mt-1">
                    From: <span className="font-medium text-fg">{selected.from.name}</span> &lt;{selected.from.email}&gt;
                  </p>
                  <p className="text-xs text-faint">To: {selected.to.join(', ') || '—'}</p>
                  {selected.cc.length > 0 && <p className="text-xs text-faint">Cc: {selected.cc.join(', ')}</p>}
                  {selected.bcc && selected.bcc.length > 0 && <p className="text-xs text-faint">Bcc: {selected.bcc.join(', ')}</p>}
                </div>
                <span className="text-xs text-faint">{new Date(selected.at).toLocaleString()}</span>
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
                        body: `${sig()}\n\n--- On ${new Date(selected.at).toLocaleString()}, ${selected.from.name} wrote:\n${selected.body}`,
                      });
                    }}
                  >
                    Reply
                  </button>
                )}
                <button className={btn2} onClick={editLabels}>Labels{selected.labels.length ? `: ${selected.labels.join(', ')}` : ''}</button>
                <button className={btn2} onClick={() => patchEntry(selected.id, { isRead: !selected.isRead })}>
                  Mark {selected.isRead ? 'unread' : 'read'}
                </button>
                {selected.folder !== 'ARCHIVE' && (
                  <button className={btn2} onClick={() => patchEntry(selected.id, { folder: 'ARCHIVE' })}>Archive</button>
                )}
                {selected.folder !== 'INBOX' && selected.inbound && (
                  <button className={btn2} onClick={() => patchEntry(selected.id, { folder: 'INBOX' })}>Move to Inbox</button>
                )}
                <button className={btnDanger} onClick={() => deleteEntry(selected.id)}>
                  {selected.folder === 'TRASH' ? 'Delete forever' : 'Move to Trash'}
                </button>
              </div>

              {/* html is built by the server from escaped text: only bold, italic, lists and links can appear. */}
              <div className="break-words rounded-md bg-subtle p-4 text-sm text-fg [&_a]:text-accent-text [&_a]:underline" dangerouslySetInnerHTML={{ __html: selected.html || '(empty body)' }} />
              {selected.attachments.length > 0 && <ul className="space-y-1 text-sm">{selected.attachments.map((f) => <li key={f.id}><button className="break-all text-start text-accent-text" onClick={() => downloadFile(`/mail/messages/${selected.id}/attachments/${f.id}`, f.name).catch((e) => setErr(errMsg(e)))}>📎 {f.name}</button> <span className="text-xs text-faint">{Math.ceil(f.sizeBytes / 1024)} KB</span></li>)}</ul>}

              {selected.deliveries && selected.deliveries.length > 0 && (
                <div className="border-t border-line pt-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase text-faint">External Delivery Status</h3>
                    {canWrite && selected.deliveries.some((d) => d.status === 'FAILED') && (
                      <button className={btn2} onClick={() => retryDelivery(selected.id)}>Retry failed</button>
                    )}
                  </div>
                  <ul className="mt-2 space-y-1 text-xs">
                    {selected.deliveries.map((d) => (
                      <li key={d.email} className="flex flex-wrap items-center justify-between gap-x-2 break-all">
                        <span>{d.email}</span>
                        <span className={d.status === 'FAILED' ? 'text-danger' : d.status === 'SENT' ? 'text-success' : 'text-faint'}>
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
              <label className="block text-xs text-faint">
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
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
              <textarea ref={bodyRef} rows={6} className={inputCls} value={compose.body} onChange={(e) => setCompose({ ...compose, body: e.target.value })} />
            </label>
            <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Formatting"><button type="button" className={btn2} onClick={() => format('**', '**')}><b>Bold</b></button><button type="button" className={btn2} onClick={() => format('*', '*')}><i>Italic</i></button><button type="button" className={btn2} onClick={() => format('\n- ', '')}>• List</button></div>
            {compose.body && <div role="group" aria-label="Preview" className="rounded bg-subtle p-2 text-sm" dangerouslySetInnerHTML={{ __html: richHtml(compose.body) }} />}
            <label className="block text-sm">Attach a file<input type="file" className="mt-1 block w-full text-sm" onChange={(e) => { const f = e.target.files?.[0]; if (f) attach(f); e.target.value = ''; }} /></label>
            {!!compose.files?.length && <ul className="text-sm">{compose.files.map((f) => <li key={f.id}>📎 {f.name} <button type="button" className="text-danger" onClick={() => detach(f.id)}>Remove</button></li>)}</ul>}
            <ErrorNote>{sendErr}</ErrorNote>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={btn2} disabled={sending} onClick={() => handleCompose('draft')}>Save Draft</button>
              <button type="button" className={btn} disabled={sending} onClick={() => handleCompose('send')}>{sending ? 'Sending…' : 'Send'}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
