'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, inputCls, useList } from '@/components/ui';
import { useRun } from '@/components/feature';
import { formatDateTime } from '@/lib/format';

export default function Instructions() {
  const versions = useList<any>(() => api('/ai/instructions'), []);
  const [text, setText] = useState<string | null>(null);
  const { run, note } = useRun(() => { setText(null); versions.reload(); });
  const current = versions.data?.[0]?.text ?? '';
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Assistant instructions</h1>
      <p className="text-sm text-muted">Added to every new conversation. They cannot replace the assistant’s safety rules.</p>
      {note}
      <textarea aria-label="Instructions" rows={6} maxLength={4000} value={text ?? current} onChange={(e) => setText(e.target.value)} className={inputCls} />
      <button className={btn} disabled={text === null} onClick={() => run(() => post('/ai/instructions', { text }), 'Saved as a new version')}>Save new version</button>
      <DataTable rows={versions.data} error={versions.error} empty="No instructions yet" columns={[
        { header: 'Version', cell: (r: any) => r.version }, { header: 'Saved', cell: (r: any) => formatDateTime(r.createdAt) }, { header: 'Text', cell: (r: any) => r.text },
        { header: '', key: 'a', cell: (r: any) => r.version !== versions.data?.[0]?.version && <button className={btn2} onClick={() => run(() => post('/ai/instructions', { text: r.text }), 'Restored')}>Use again</button> },
      ]} />
    </div>
  );
}
