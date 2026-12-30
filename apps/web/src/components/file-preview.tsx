'use client';
import { useEffect, useState } from 'react';
import { session } from '@/lib/api';

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Shows PDFs, PNG/JPEG images and plain text in the page. The type comes from the file's bytes, set by the server. */
export function FilePreview({ path, mimeType, name }: { path: string; mimeType: string; name: string }) {
  const kind = mimeType === 'application/pdf' ? 'pdf' : /^image\/(png|jpeg)$/.test(mimeType) ? 'image' : /\.(txt|md|csv|json|log)$/i.test(name) ? 'text' : null;
  const [url, setUrl] = useState(''); const [text, setText] = useState(''); const [err, setErr] = useState('');
  useEffect(() => {
    if (!kind) return;
    let made = '', live = true;
    fetch(BASE + path, { headers: { Authorization: `Bearer ${session.access}` } }).then(async (r) => {
      if (!r.ok) throw new Error('Preview failed');
      const blob = await r.blob();
      if (!live) return;
      if (kind === 'text') setText((await blob.slice(0, 100_000).text()));
      else setUrl((made = URL.createObjectURL(new Blob([blob], { type: mimeType }))));
    }).catch(() => live && setErr('Preview is not available'));
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [path, mimeType, kind]);
  if (!kind) return null;
  return (
    <section className="space-y-2"><h3 className="text-sm font-semibold">Preview</h3>
      {err ? <p className="text-sm text-faint">{err}</p>
        : kind === 'text' ? <pre tabIndex={0} aria-label={name} className="max-h-96 overflow-auto rounded-lg bg-surface p-3 text-xs ring-1 ring-line">{text}</pre>
        : !url ? <p className="text-sm text-faint">Loading…</p>
        : kind === 'image' ? <img src={url} alt={name} className="max-h-96 max-w-full rounded-lg ring-1 ring-line" />
        : <iframe src={url} title={name} className="h-[32rem] w-full rounded-lg ring-1 ring-line" />}
    </section>
  );
}
