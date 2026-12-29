'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, errMsg, inputCls, ErrorNote } from '@/components/ui';

export default function RatePage() {
  const { token } = useParams<{ token: string }>();
  const [info, setInfo] = useState<any>(null); const [rating, setRating] = useState(0); const [comment, setComment] = useState(''); const [err, setErr] = useState(''); const [done, setDone] = useState(false);
  useEffect(() => { api(`/public/csat/${token}`, { auth: false }).then(setInfo).catch((e) => setErr(errMsg(e))); }, [token]);
  return (
    <main className="grid min-h-screen place-items-center p-4"><div className="w-full max-w-md space-y-4 rounded-xl bg-surface p-8 shadow-sm ring-1 ring-line">
      {!info ? <p role={err ? 'alert' : undefined} className={err ? 'text-danger' : 'text-faint'}>{err || 'Loading…'}</p> : <>
        <h1 className="text-xl font-semibold">How did {info.from} do?</h1><p className="text-sm text-muted">{info.code}: {info.subject}</p>
        {done || info.rated ? <p role="status" className="text-success">Thank you for your feedback.</p> : <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); setErr(''); try { await post(`/public/csat/${token}`, { rating, comment: comment || undefined }, false); setDone(true); } catch (x) { setErr(errMsg(x)); } }}>
          <fieldset className="flex flex-wrap gap-2"><legend className="sr-only">Rating from 1 to 5</legend>{[1, 2, 3, 4, 5].map((n) => <label key={n} className={`grid h-10 w-10 cursor-pointer place-items-center rounded-md border has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${rating === n ? 'border-accent bg-accent text-accent-fg' : 'border-line-strong'}`}><input type="radio" name="rating" className="sr-only" checked={rating === n} onChange={() => setRating(n)} />{n}</label>)}</fieldset>
          <p className="text-xs text-faint">1 = poor, 5 = excellent</p>
          <textarea aria-label="Comment" placeholder="Anything we should know?" maxLength={1000} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} className={inputCls} />
          <ErrorNote>{err}</ErrorNote>
          <button disabled={!rating} className={btn + ' w-full py-2'}>Send rating</button></form>}
      </>}
    </div></main>
  );
}
