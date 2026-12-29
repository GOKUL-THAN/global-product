'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, post, upload } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, Modal, UploadModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { downloadFile } from '@/lib/download';

export default function SignDocument() {
  const { id } = useParams<{ id: string }>(); const r = useRouter();
  const me = useMe(); const canWrite = me.permissions.includes('sign.write');
  const { data: doc, error, reload } = useList<any>(() => api(`/sign/documents/${id}`), [id]);
  const [msg, setMsg] = useState(''); const [modal, setModal] = useState<'' | 'send' | 'version' | 'verify'>('');
  const [signers, setSigners] = useState([{ name: '', email: '' }]); const [sendErr, setSendErr] = useState(''); const [busy, setBusy] = useState(false); const [verdict, setVerdict] = useState('');
  if (error) return <p role="alert" className="text-red-600">{error}</p>;
  if (!doc) return <p className="text-slate-500">Loading…</p>;
  const open = doc.requests.some((x: any) => x.status === 'SENT');
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(''); try { await fn(); setMsg(ok); reload(); } catch (e) { setMsg(errMsg(e)); } };
  const setSigner = (i: number, k: 'name' | 'email', v: string) => setSigners(signers.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSendErr(''); setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      const req = await post('/sign/requests', { documentId: id, title: f.get('title'), message: f.get('message') || undefined, parallel: f.get('parallel') === 'on', signers: signers.map((s) => ({ email: s.email.trim(), name: s.name.trim() || undefined })) });
      r.push(`/sign/requests/${req.id}`);
    } catch (x) { setSendErr(errMsg(x)); setBusy(false); }
  }
  return (
    <div className="space-y-4">
      <Link href="/sign" className="text-sm text-indigo-600">← Sign documents</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{doc.title} <span className="rounded bg-slate-100 px-2 py-0.5 align-middle text-xs">{doc.status}</span></h1>
        <div className="flex flex-wrap gap-2">
          {canWrite && !open && doc.status !== 'SIGNED' && <button className={btn} onClick={() => setModal('send')}>Send for signature</button>}
          <button className={btn2} onClick={() => act(() => downloadFile(`/sign/documents/${id}/file`, doc.title), 'Download started')}>Download</button>
          {doc.status === 'SIGNED' && <button className={btn2} onClick={() => act(() => downloadFile(`/sign/documents/${id}/certificate`, 'certificate.pdf'), 'Download started')}>Certificate</button>}
          <button className={btn2} onClick={() => { setVerdict(''); setModal('verify'); }}>Verify a copy</button>
          {canWrite && !open && doc.status !== 'SIGNED' && <button className={btn2} onClick={() => setModal('version')}>Replace file</button>}
          {canWrite && !doc.requests.length && <button className="text-red-600" onClick={() => confirm('Delete this document?') && act(async () => { await api(`/sign/documents/${id}`, { method: 'DELETE' }); r.push('/sign'); }, 'Deleted')}>Delete</button>}
        </div>
      </div>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      {verdict && <p role="status" className="rounded-md bg-slate-100 p-3 text-sm">{verdict}</p>}
      <p className="break-all text-xs text-slate-500">SHA-256 of current file: {doc.versions[0]?.checksum} · version {doc.versions[0]?.versionNo}</p>
      <h2 className="font-semibold">Signature requests</h2>
      <DataTable rows={doc.requests} empty="Not sent yet" columns={[{ header: 'Title', cell: (x: any) => <Link className="text-indigo-600" href={`/sign/requests/${x.id}`}>{x.title}</Link> }, { header: 'Status', cell: (x: any) => x.status }, { header: 'Sent', cell: (x: any) => new Date(x.createdAt).toLocaleString() }]} />
      {modal === 'version' && <UploadModal title="Replace file" onClose={() => setModal('')} onSubmit={async (fd) => { await upload(`/sign/documents/${id}/version`, fd); reload(); }} />}
      {modal === 'verify' && <UploadModal title="Verify a copy" onClose={() => setModal('')} onSubmit={async (fd) => { const v = await upload(`/sign/documents/${id}/verify`, fd); setVerdict(v.matches ? `Match: this file is identical to the ${v.signed ? 'signed' : 'current'} document.` : `No match: this file differs from the ${v.signed ? 'signed' : 'current'} document.`); }} />}
      {modal === 'send' && <Modal title="Send for signature" onClose={() => setModal('')}>
        <form onSubmit={send} className="space-y-3 text-sm">
          <label className="block">Request title *<input name="title" required maxLength={200} defaultValue={doc.title} className={inputCls} /></label>
          <label className="block">Message<textarea name="message" rows={2} maxLength={1000} className={inputCls} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" name="parallel" />Everyone can sign at once (otherwise in the order below)</label>
          {signers.map((s, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label={`Signer ${i + 1} name`} placeholder="Name" value={s.name} onChange={(e) => setSigner(i, 'name', e.target.value)} className={inputCls} />
              <input aria-label={`Signer ${i + 1} email`} placeholder="Email" type="email" required value={s.email} onChange={(e) => setSigner(i, 'email', e.target.value)} className={inputCls} />
              {signers.length > 1 && <button type="button" aria-label={`Remove signer ${i + 1}`} onClick={() => setSigners(signers.filter((_, j) => j !== i))}>✕</button>}
            </div>))}
          {signers.length < 20 && <button type="button" className="text-indigo-600" onClick={() => setSigners([...signers, { name: '', email: '' }])}>+ Add signer</button>}
          {sendErr && <p role="alert" className="text-red-600">{sendErr}</p>}
          <div className="flex justify-end gap-2"><button type="button" className={btn2} onClick={() => setModal('')}>Cancel</button><button className={btn} disabled={busy}>{busy ? 'Sending…' : 'Send'}</button></div>
        </form>
      </Modal>}
    </div>
  );
}
