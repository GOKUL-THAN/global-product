'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, useList } from '@/components/ui';

/** Email-to-ticket address and the chat window, for Desk admins. */
export function DeskChannels() {
  const ch = useList<any>(() => api('/desk/channels'), []); const [path, setPath] = useState(''); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); ch.reload(); } catch (e) { setErr(errMsg(e)); } };
  const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
  return (
    <section className="space-y-3 text-sm"><h2 className="text-base font-medium">Email and chat channels</h2>
      {err && <p role="alert" className="text-red-600">{err}</p>}
      <div className="space-y-1"><p><b>Email to ticket:</b> {ch.data?.inboundConfigured ? 'an inbound address is set up.' : 'not set up.'} Point your mail provider’s inbound webhook at this address. It must POST JSON with from, subject, text and messageId.</p>
        <button className={btn2} onClick={() => run(async () => { if (ch.data?.inboundConfigured && !confirm('The current address will stop working. Continue?')) return; setPath((await post('/desk/channels/inbound-key')).path); })}>{ch.data?.inboundConfigured ? 'Replace address' : 'Create address'}</button>
        {path && <p className="break-all rounded bg-amber-50 p-2">{apiBase}{path}<br /><span className="text-xs">Copy it now; it is not shown again.</span></p>}</div>
      <div className="space-y-1"><p><b>Chat window:</b> {ch.data?.widgetEnabled ? 'on' : 'off'}</p>
        <button className={btn} onClick={() => run(() => api('/desk/channels/widget', { method: 'PUT', body: JSON.stringify({ enabled: !ch.data?.widgetEnabled }) }))}>{ch.data?.widgetEnabled ? 'Turn off' : 'Turn on'}</button>
        {ch.data?.widgetEnabled && <><p>Put this on your website:</p><pre className="overflow-x-auto rounded bg-slate-100 p-2 text-xs">{`<iframe src="${typeof location === 'undefined' ? '' : location.origin}/chat/${ch.data.widgetKey}" title="Chat with us" width="360" height="520"></iframe>`}</pre></>}</div>
    </section>
  );
}
