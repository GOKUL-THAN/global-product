'use client';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, FormModal, inputCls, useList } from '@/components/ui';
import { csv } from '@/components/feature';

export default function TeamChat() {
  const channels = useList<any>(() => api('/chat/channels'), []);
  const people = useList<any>(() => api('/chat/people'), []);
  const [id, setId] = useState(''); const [messages, setMessages] = useState<any[]>([]); const [text, setText] = useState(''); const [err, setErr] = useState('');
  const [modal, setModal] = useState<'channel' | 'direct' | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const current = channels.data?.find((c: any) => c.id === id);
  const load = () => (id ? api(`/chat/channels/${id}/messages`).then((m) => { setMessages(m); setErr(''); }).catch((e) => setErr(errMsg(e))) : Promise.resolve());
  // New messages are fetched every few seconds while the page is open.
  useEffect(() => { setMessages([]); load(); const t = setInterval(() => { if (!document.hidden) load(); }, 4000); return () => clearInterval(t); /* eslint-disable-next-line */ }, [id]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length]);
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); channels.reload(); await load(); } catch (e) { setErr(errMsg(e)); } };
  async function send(e: React.FormEvent) {
    e.preventDefault(); const body = text.trim(); if (!body) return;
    await act(async () => { await post(`/chat/channels/${id}/messages`, { body }); setText(''); });
  }
  const others = (people.data ?? []).map((p: any) => ({ value: p.id, label: p.fullName }));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Chat</h1><div className="flex gap-2"><button className={btn} onClick={() => setModal('channel')}>New channel</button><button className={btn2} onClick={() => setModal('direct')}>Direct message</button></div></div>
      {(channels.error || err) && <p role="alert" className="text-sm text-red-600">{channels.error || err}</p>}
      <div className="grid gap-4 md:grid-cols-[14rem_1fr]">
        <ul className="rounded-lg bg-white p-2 text-sm ring-1 ring-slate-200">{(channels.data ?? []).map((c: any) => <li key={c.id}><button aria-current={c.id === id} onClick={() => setId(c.id)} className={`flex w-full justify-between rounded px-2 py-1 text-left ${c.id === id ? 'bg-indigo-50 font-medium' : ''}`}><span>{c.isDirect ? '' : c.isPrivate ? '🔒 ' : '# '}{c.name}</span>{c.unread > 0 && c.id !== id && <span className="text-indigo-600">{c.unread}</span>}</button></li>)}
          {channels.data?.length === 0 && <li className="p-2 text-slate-500">No conversations yet.</li>}</ul>
        <div className="flex h-[65vh] flex-col rounded-lg bg-white ring-1 ring-slate-200">
          {!current ? <p className="p-4 text-sm text-slate-500">Choose a conversation.</p> : <>
            <div className="flex items-center justify-between border-b p-2 text-sm"><b>{current.name}</b>{!current.isDirect && (current.joined ? <button className={btn2} onClick={() => act(() => post(`/chat/channels/${id}/leave`))}>Leave</button> : <button className={btn2} onClick={() => act(() => post(`/chat/channels/${id}/join`))}>Join</button>)}</div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3 text-sm">{messages.map((m) => <div key={m.id}><b>{m.mine ? 'You' : m.sender}</b> <span className="text-xs text-slate-400">{new Date(m.createdAt).toLocaleString()}</span>{m.mine && <button aria-label="Delete message" className="ml-2 text-xs text-slate-400" onClick={() => act(() => api(`/chat/messages/${m.id}`, { method: 'DELETE' }))}>✕</button>}<p className="whitespace-pre-wrap break-words">{m.body}</p></div>)}<div ref={end} /></div>
            <form onSubmit={send} className="flex gap-2 border-t p-2"><input aria-label="Message" value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} disabled={!current.joined} placeholder={current.joined ? 'Write a message' : 'Join to write'} className={inputCls} /><button className={btn} disabled={!current.joined || !text.trim()}>Send</button></form>
          </>}
        </div>
      </div>
      {modal === 'channel' && <FormModal title="New channel" onClose={() => setModal(null)} onSubmit={async (v) => { const c = await post('/chat/channels', { name: v.name, isPrivate: v.isPrivate === 'yes', memberIds: csv(v.memberIds) }); channels.reload(); setId(c.id); }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'isPrivate', label: 'Private', type: 'select', required: true, options: [{ value: 'no', label: 'No — anyone can join' }, { value: 'yes', label: 'Yes — members only' }] }, { name: 'memberIds', label: 'Members', type: 'multiselect', options: others }]} />}
      {modal === 'direct' && <FormModal title="Direct message" onClose={() => setModal(null)} submitLabel="Open" onSubmit={async (v) => { const c = await post('/chat/direct', { userId: v.userId }); channels.reload(); setId(c.id); }} fields={[{ name: 'userId', label: 'Person', type: 'select', required: true, options: others }]} />}
    </div>
  );
}
