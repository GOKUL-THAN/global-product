'use client';
import { useEffect, useRef, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, errMsg, inputCls } from '@/components/ui';

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Public signer page. The token stays in the URL fragment so it is not written to web server logs. */
export default function SignPublicDocument() {
  const [token, setToken] = useState(''); const [info, setInfo] = useState<any>(null); const [error, setError] = useState(''); const [done, setDone] = useState('');
  const [preview, setPreview] = useState<{ url: string; type: string } | null>(null);
  const [name, setName] = useState(''); const [type, setType] = useState<'TYPED' | 'DRAWN'>('TYPED'); const [consent, setConsent] = useState(false); const [drawn, setDrawn] = useState(false); const [busy, setBusy] = useState(false); const [reason, setReason] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null); const drawing = useRef(false);

  useEffect(() => {
    const t = new URLSearchParams(location.hash.slice(1)).get('token') ?? '';
    setToken(t);
    let url = '';
    (async () => {
      try {
        const i = await api(`/sign/public/${encodeURIComponent(t)}`, { auth: false });
        setInfo(i); setName(i.name ?? '');
        const res = await fetch(`${BASE}/sign/public/${encodeURIComponent(t)}/file`);
        if (!res.ok) throw new Error('Could not load the document');
        const blob = await res.blob(); url = URL.createObjectURL(blob); setPreview({ url, type: blob.type });
      } catch (e) { setError(errMsg(e)); }
    })();
    return () => { if (url) URL.revokeObjectURL(url); };
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => { const b = e.currentTarget.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * e.currentTarget.width, ((e.clientY - b.top) / b.height) * e.currentTarget.height] as const; };
  const clear = () => { canvas.current?.getContext('2d')?.clearRect(0, 0, 500, 150); setDrawn(false); };

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError('');
    if (type === 'DRAWN' && !drawn) return setError('Draw your signature first');
    setBusy(true);
    try {
      const r = await post(`/sign/public/${token}/sign`, { name, signatureType: type, signatureData: type === 'TYPED' ? name : canvas.current!.toDataURL('image/png'), consent }, false);
      setDone(r.completed ? 'Signed. Everyone has now signed this document.' : 'Signed. The next signer has been notified.');
    } catch (x) { setError(errMsg(x)); } finally { setBusy(false); }
  }
  async function decline() {
    if (!confirm('Decline to sign this document?')) return;
    setError(''); setBusy(true);
    try { await post(`/sign/public/${token}/decline`, { reason: reason || undefined }, false); setDone('You declined to sign. The sender has been told.'); }
    catch (x) { setError(errMsg(x)); } finally { setBusy(false); }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <p className="font-semibold">Global Minds Sign</p>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {!info && !error && <p className="text-slate-500">Loading…</p>}
      {info && <>
        <h1 className="text-2xl font-semibold">{info.title}</h1>
        <p className="text-sm text-slate-600">{info.from} asks {info.email} to sign “{info.document}”.</p>
        {info.message && <p className="rounded-md bg-slate-100 p-3 text-sm">{info.message}</p>}
        {preview && <>
          {preview.type.startsWith('image/') ? <img src={preview.url} alt={info.document} className="max-h-[28rem] border" /> : <iframe src={preview.url} title={info.document} className="h-[28rem] w-full border" />}
          <a className="text-sm text-indigo-600" href={preview.url} download={info.document}>Download document</a>
        </>}
        <p className="break-all text-xs text-slate-500">SHA-256: {info.sha256}</p>
        {done ? <p role="status" className="rounded-md bg-green-50 p-3 text-green-800">{done}</p>
          : !info.canSign ? <p role="status" className="rounded-md bg-amber-50 p-3 text-amber-900">Nothing to do: your signature is {info.signatureStatus.toLowerCase()} and the request is {info.requestStatus.toLowerCase()}.</p>
          : <form onSubmit={submit} className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
            <label className="block text-sm">Your full name *<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></label>
            <fieldset className="flex gap-4 text-sm"><legend className="sr-only">Signature style</legend>
              <label><input type="radio" checked={type === 'TYPED'} onChange={() => setType('TYPED')} /> Type</label>
              <label><input type="radio" checked={type === 'DRAWN'} onChange={() => { setType('DRAWN'); setDrawn(false); }} /> Draw</label></fieldset>
            {type === 'TYPED' ? <p className="min-h-12 border-b font-serif text-3xl italic">{name}</p> : <div>
              <canvas ref={canvas} width={500} height={150} aria-label="Signature pad" className="w-full max-w-lg touch-none rounded-md border border-slate-300"
                onPointerDown={(e) => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const c = e.currentTarget.getContext('2d')!; c.lineWidth = 2; c.lineCap = 'round'; c.beginPath(); c.moveTo(...point(e)); }}
                onPointerMove={(e) => { if (!drawing.current) return; const c = e.currentTarget.getContext('2d')!; c.lineTo(...point(e)); c.stroke(); setDrawn(true); }}
                onPointerUp={() => { drawing.current = false; }} />
              <button type="button" className="block text-sm text-indigo-600" onClick={clear}>Clear</button></div>}
            <label className="flex gap-2 text-sm"><input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I have reviewed the document and agree to sign it electronically.</label>
            <button className={btn} disabled={busy}>Sign document</button>
            <div className="flex gap-2 border-t pt-3"><input aria-label="Reason for declining" placeholder="Reason for declining (optional)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} /><button type="button" className={btn2} disabled={busy} onClick={decline}>Decline</button></div>
          </form>}
      </>}
    </main>
  );
}
