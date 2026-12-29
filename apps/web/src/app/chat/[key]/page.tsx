'use client';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, inputCls } from '@/components/ui';

export default function Chat() {
  const { key } = useParams<{ key: string }>(); const store = `gm_chat_${key}`;
  const [info, setInfo] = useState<any>(null); const [token, setToken] = useState(''); const [chat, setChat] = useState<any>(null); const [err, setErr] = useState(''); const [text, setText] = useState('');
  useEffect(() => { setToken(sessionStorage.getItem(store) ?? ''); api(`/public/desk/widget/${key}`, { auth: false }).then(setInfo).catch((e) => setErr(errMsg(e))); }, [key, store]);
  const load = useCallback(() => { if (token) api(`/public/desk/chat/${token}`, { auth: false }).then(setChat).catch((e) => setErr(errMsg(e))); }, [token]);
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [load]);
  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('');
    const v = Object.fromEntries(new FormData(e.currentTarget));
    try { const r = await post(`/public/desk/widget/${key}`, v, false); sessionStorage.setItem(store, r.token); setToken(r.token); } catch (x) { setErr(errMsg(x)); }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    try { setChat(await post(`/public/desk/chat/${token}`, { message: text }, false)); setText(''); } catch (x) { setErr(errMsg(x)); }
  }
  return (
    <main className="mx-auto flex h-screen max-w-md flex-col gap-3 p-4">
      <h1 className="font-semibold">{info ? `Chat with ${info.company}` : 'Chat'}</h1>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      {!token ? <form onSubmit={start} className="space-y-2">
        <label className="block text-sm">Your name<input name="name" required minLength={2} className={inputCls} /></label>
        <label className="block text-sm">Email<input name="email" type="email" required className={inputCls} /></label>
        <label className="block text-sm">How can we help?<textarea name="message" required rows={4} maxLength={2000} className={inputCls} /></label>
        <button className={btn}>Start chat</button></form> : <>
        <ul className="flex-1 space-y-2 overflow-y-auto">{(chat?.messages ?? []).map((m: any) => <li key={m.id} className={`max-w-[85%] rounded-lg p-2 text-sm ${m.mine ? 'ml-auto bg-indigo-600 text-white' : 'bg-white ring-1 ring-slate-200'}`}><span className="block text-xs opacity-75">{m.author}</span><span className="whitespace-pre-wrap">{m.body}</span></li>)}</ul>
        {chat?.closed ? <p className="text-sm text-slate-500">This conversation is closed.</p> : <form onSubmit={send} className="flex gap-2"><input aria-label="Message" required maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} className={inputCls} /><button className={btn}>Send</button></form>}
      </>}
    </main>
  );
}
