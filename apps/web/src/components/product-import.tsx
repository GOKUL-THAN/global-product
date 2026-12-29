'use client';
import { useState } from 'react';
import { post } from '@/lib/api';
import { btn2, errMsg } from '@/components/ui';
import { downloadCsv } from '@/lib/download';

export function ProductCsv({ canWrite, onDone }: { canWrite: boolean; onDone: () => void }) {
  const [msg, setMsg] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button className={btn2} onClick={() => downloadCsv('/inventory/products/export', 'products.csv').catch((e) => setMsg(errMsg(e)))}>Export CSV</button>
      {canWrite && <label>Import CSV <input type="file" accept=".csv,text/csv" className="max-w-full text-xs" onChange={async (e) => {
        const input = e.currentTarget; const file = input.files?.[0]; if (!file) return; setMsg('Importing…');
        try { const r = await post('/inventory/products/import', { csv: await file.text() }); setMsg(`Created ${r.created}, updated ${r.updated}.`); onDone(); } catch (x) { setMsg(errMsg(x)); } finally { input.value = ''; }
      }} /></label>}
      {msg && <span role="status">{msg}</span>}
    </div>
  );
}
