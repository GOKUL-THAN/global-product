'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

/** One "name, probability" per line. A stage keeps its identity while its name is unchanged. */
function parse(text: string, before: any[] = []) {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const at = line.lastIndexOf(',');
    const name = (at < 0 ? line : line.slice(0, at)).trim();
    return { name, probability: Math.round(Number(at < 0 ? 0 : line.slice(at + 1))) || 0, key: before.find((s) => s.name === name)?.key };
  });
}
const open = (stages: any[]) => stages.filter((s) => s.key !== 'WON' && s.key !== 'LOST');

export default function Pipelines() {
  const admin = useMe().permissions.includes('crm.admin');
  const { data, error, reload } = useList<any>(() => api('/crm/pipelines'), []);
  const [editing, setEditing] = useState<any>(null); const [msg, setMsg] = useState('');
  async function remove(p: any) {
    if (!confirm(`Delete the ${p.name} pipeline?`)) return;
    setMsg(''); try { await api(`/crm/pipelines/${p.id}`, { method: 'DELETE' }); reload(); } catch (e) { setMsg(errMsg(e)); }
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Sales pipelines</h1>{admin && <button className={btn} onClick={() => setEditing({})}>New pipeline</button>}</div>
      <p className="text-sm text-slate-600">Every pipeline ends in Won and Lost.</p>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <DataTable rows={data ?? null} loading={!data} error={error} empty="No pipelines" columns={[
        { header: 'Name', cell: (p: any) => p.name },
        { header: 'Stages', cell: (p: any) => open(p.stages).map((s: any) => `${s.name} ${s.probability}%`).join(' → ') },
        { header: '', cell: (p: any) => admin && p.id && <span className="space-x-3"><button className="text-indigo-600" onClick={() => setEditing(p)}>Edit</button><button className="text-red-600" onClick={() => remove(p)}>Delete</button></span> },
      ]} />
      {editing && <FormModal title={editing.id ? `Edit ${editing.name}` : 'New pipeline'} submitLabel="Save" onClose={() => setEditing(null)}
        initial={{ name: editing.name ?? '', stages: open(editing.stages ?? []).map((s: any) => `${s.name}, ${s.probability}`).join('\n') }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'stages', label: 'Stages in order, one per line: name, win probability %', type: 'textarea', required: true }]}
        onSubmit={async (v) => {
          const body = { name: v.name, stages: parse(v.stages, editing.stages) };
          if (editing.id) await api(`/crm/pipelines/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) }); else await post('/crm/pipelines', body);
          reload();
        }} />}
    </div>
  );
}
