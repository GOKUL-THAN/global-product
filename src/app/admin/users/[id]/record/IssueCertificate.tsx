'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/lib/clientApi';

export default function IssueCertificate({ userId }: { userId: string }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState('');

  const issue = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!window.confirm(`Issue the certificate "${title}"? The student is notified.`)) return;
    setSending(true);
    const res = await apiRequest('/api/admin/certificates', 'POST', { userId, title });
    setSending(false);
    setResult(res.ok ? 'Certificate issued.' : res.error);
    if (res.ok) {
      setTitle('');
      router.refresh();
    }
  };

  return (
    <form onSubmit={issue} className="card flex flex-wrap items-center gap-2 p-4">
      <label className="min-w-[220px] flex-1 text-sm font-semibold text-slate-700">Issue a certificate
        <input required minLength={3} maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Winner, Science Exhibition 2026" className="input-field mt-1 w-full" />
      </label>
      <button type="submit" disabled={sending} className="btn-primary self-end px-4 py-2 text-sm">{sending ? 'Issuing...' : 'Issue'}</button>
      <p className="w-full text-sm text-slate-600" role="status">{result}</p>
    </form>
  );
}
