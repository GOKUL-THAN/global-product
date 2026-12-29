'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { errMsg, useList } from '@/components/ui';

/** Which modules may send in-app notices to the signed-in person. */
export function NotificationSettings() {
  const { data, reload } = useList<any>(() => api('/notifications/preferences'), []); const [err, setErr] = useState('');
  if (!data) return <p className="p-3 text-xs text-slate-500">Loading…</p>;
  return (
    <fieldset className="border-b border-slate-200 px-3 py-2 text-xs"><legend className="sr-only">Notify me about</legend>
      <p className="mb-1 font-medium">Notify me about</p>
      <div className="grid grid-cols-2 gap-1">{data.modules.map((m: string) => <label key={m} className="flex items-center gap-1 capitalize">
        <input type="checkbox" checked={!data.muted.includes(m)} onChange={async (e) => { setErr(''); const muted = e.target.checked ? data.muted.filter((x: string) => x !== m) : [...data.muted, m]; try { await api('/notifications/preferences', { method: 'PUT', body: JSON.stringify({ muted }) }); reload(); } catch (x) { setErr(errMsg(x)); } }} /> {m === 'crm' ? 'CRM' : m === 'workdrive' ? 'WorkDrive' : m}</label>)}</div>
      {err && <p role="alert" className="text-red-600">{err}</p>}
    </fieldset>
  );
}
