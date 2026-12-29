'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn, FormModal, useList } from '@/components/ui';
import { useRun } from '@/components/feature';
import { useMe } from '@/lib/me';

export default function Retention() {
  const isAdmin = useMe().permissions.includes('workdrive.admin');
  const rule = useList<any>(() => api('/workdrive/retention'), []);
  const [open, setOpen] = useState(false);
  const { note } = useRun();
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">File retention</h1>
      {note}
      {rule.error && <p role="alert" className="text-sm text-red-600">{rule.error}</p>}
      {rule.data && <p className="text-sm">Versions kept per file: <b>{rule.data.keepVersions ?? 'all'}</b> · Files cannot be deleted for: <b>{rule.data.keepDays ? `${rule.data.keepDays} days` : 'no minimum'}</b></p>}
      <p className="text-sm text-slate-600">Lowering the number of versions permanently removes older ones the next time each file is uploaded.</p>
      {isAdmin && <button className={btn} onClick={() => setOpen(true)}>Change</button>}
      {open && <FormModal title="Retention" onClose={() => setOpen(false)} initial={{ keepVersions: String(rule.data?.keepVersions ?? ''), keepDays: String(rule.data?.keepDays ?? '') }}
        fields={[{ name: 'keepVersions', label: 'Versions to keep (blank = all)', type: 'number' }, { name: 'keepDays', label: 'Minimum days before deletion (blank = none)', type: 'number' }]}
        onSubmit={async (v) => { await api('/workdrive/retention', { method: 'PUT', body: JSON.stringify({ keepVersions: v.keepVersions ? Number(v.keepVersions) : undefined, keepDays: v.keepDays ? Number(v.keepDays) : undefined }) }); rule.reload(); }} />}
    </div>
  );
}
