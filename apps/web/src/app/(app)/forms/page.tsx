'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn, DataTable, useList } from '@/components/ui';
import { useMe } from '@/lib/me';
import { FormBuilder } from '@/components/form-builder';

export default function Forms() {
  const canWrite = useMe().permissions.includes('forms.write'); const [creating, setCreating] = useState(false);
  const list = useList(() => api('/forms'), []);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Forms</h1>{canWrite && <button className={btn} onClick={() => setCreating(true)}>New form</button>}</div>
      <DataTable rows={list.data} error={list.error} loading empty="No forms yet" columns={[
        { header: 'Name', cell: (f: any) => (canWrite ? <Link className="text-accent-text" href={`/forms/${f.id}`}>{f.name}</Link> : f.name) }, { header: 'Status', cell: (f: any) => f.status }, { header: 'Creates leads', cell: (f: any) => (f.createLead ? 'Yes' : 'No') }, { header: 'Submissions', cell: (f: any) => f._count.submissions }]} />
      {creating && <FormBuilder onClose={() => setCreating(false)} onSaved={(f) => location.assign(`/forms/${f.id}`)} />}
    </div>
  );
}
