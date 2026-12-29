'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Assistant() {
  const status = useList<any>(() => api('/ai/status'), []);
  const list = useList<any[]>(() => api('/ai/conversations'), []);
  const [conv, setConv] = useState<any>(null); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<any>) => {
    setErr(''); setBusy(true);
    try { const c = await fn(); setConv(c); if (c?.warning) setErr(c.warning); return true; }
    catch (e) { setErr(errMsg(e)); return false; }
    finally { setBusy(false); list.reload(); }
  };
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim(); if (!t) return;
    if (await run(() => post(conv ? `/ai/conversations/${conv.id}/messages` : '/ai/conversations', { text: t }))) setText('');
  }
  const admin = useMe().permissions.includes('admin.organization.manage');
  const usage = useList<any>(() => (admin ? api('/ai/usage') : Promise.resolve(null)), [admin, conv]);
  const off = status.data && (!status.data.configured || !status.data.enabled);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">GMT AI</h1><button className={btn2} disabled={busy} onClick={() => { setConv(null); setErr(''); }}>New conversation</button></div>
      <p className="text-sm text-slate-600">Answers come from Claude. Your questions and the records needed to answer them are sent to Anthropic. It can only reach what you can, and it asks before changing anything. Check important figures.</p>
      {status.error && <p role="alert" className="text-sm text-red-600">{status.error}</p>}
      {admin && status.data && <p className="text-xs text-slate-500"><label className="mr-3 inline-flex items-center gap-1"><input type="checkbox" checked={status.data.enabled} onChange={async (e) => { try { await api('/ai/settings', { method: 'PUT', body: JSON.stringify({ enabled: e.target.checked }) }); status.reload(); } catch (x) { setErr(errMsg(x)); } }} />Assistant on for this organization</label>
        {usage.data && `This month: ${usage.data.inputTokens.toLocaleString()} input and ${usage.data.outputTokens.toLocaleString()} output tokens.`}</p>}
      {status.data && !status.data.enabled && <p role="status" className="rounded bg-amber-50 p-3 text-sm text-amber-800">An administrator has turned the assistant off.</p>}
      {status.data && !status.data.configured && <p role="status" className="rounded bg-amber-50 p-3 text-sm text-amber-800">The assistant is not set up yet. An administrator of the server needs to add a Claude API credential.</p>}
      <div className="grid gap-4 md:grid-cols-[14rem_1fr]">
        <ul className="space-y-1 text-sm">{list.data?.map((c) => <li key={c.id} className="flex items-center gap-1">
          <button className={`flex-1 truncate rounded px-2 py-1 text-left hover:bg-slate-100 ${conv?.id === c.id ? 'bg-slate-100 font-medium' : ''}`} disabled={busy} onClick={() => run(() => api(`/ai/conversations/${c.id}`))}>{c.title}</button>
          <button aria-label={`Delete ${c.title}`} className="text-slate-400 hover:text-red-600" disabled={busy} onClick={async () => { if (!confirm('Delete this conversation?')) return; try { await api(`/ai/conversations/${c.id}`, { method: 'DELETE' }); if (conv?.id === c.id) setConv(null); setErr(''); list.reload(); } catch (e) { setErr(errMsg(e)); } }}>✕</button></li>)}</ul>
        <div className="space-y-3">
          <div aria-live="polite" className="space-y-2">{conv?.entries.map((m: any, i: number) => m.role === 'tool'
            ? <p key={i} className="text-xs text-slate-400">Used: {m.text}</p>
            : <p key={i} className={`whitespace-pre-wrap rounded-lg p-3 text-sm ${m.role === 'user' ? 'ml-8 bg-indigo-50' : 'mr-8 bg-white ring-1 ring-slate-200'}`}>{m.text}</p>)}
            {busy && <p className="text-sm text-slate-500">Working…</p>}</div>
          {conv?.pending.length > 0 && <section aria-label="Confirm action" className="space-y-2 rounded-lg bg-amber-50 p-3 ring-1 ring-amber-200">
            <h2 className="text-sm font-medium">Do you want to do this?</h2>
            {conv.pending.map((a: any) => <div key={a.id} className="text-sm"><p>{a.summary}</p><dl className="text-xs text-slate-600">{Object.entries(a.input).map(([k, v]) => <div key={k} className="flex gap-1"><dt className="font-medium">{k}:</dt><dd className="whitespace-pre-wrap break-all">{String(v)}</dd></div>)}</dl></div>)}
            <div className="flex gap-2"><button className={btn} disabled={busy} onClick={() => run(() => post(`/ai/conversations/${conv.id}/confirm`, { actionId: conv.pending[0].id, approve: true }))}>Confirm</button>
              <button className={btn2} disabled={busy} onClick={() => run(() => post(`/ai/conversations/${conv.id}/confirm`, { actionId: conv.pending[0].id, approve: false }))}>Cancel action</button></div></section>}
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <form onSubmit={send} className="flex gap-2">
            <input aria-label="Message" placeholder="Ask about your business data" maxLength={4000} className={inputCls} value={text} disabled={off || !!conv?.pending.length} onChange={(e) => setText(e.target.value)} />
            <button className={btn} disabled={busy || off || !text.trim() || !!conv?.pending.length}>Send</button></form>
        </div>
      </div>
    </div>
  );
}
