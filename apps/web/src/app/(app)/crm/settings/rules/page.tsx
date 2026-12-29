'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn2, useList } from '@/components/ui';
import { Section, useRun } from '@/components/feature';

const FIELDS: [string, string][] = [['amountPaise', 'Amount'], ['expectedClose', 'Expected close date'], ['accountId', 'Account'], ['contactId', 'Contact'], ['competitor', 'Competitor']];

function Node({ t }: { t: any }) {
  return <li><span className="font-medium">{t.name}</span> <span className="text-slate-500">states {t.states.join(', ')} · {t.openDeals} open deals · ₹{(t.openPaise / 100).toLocaleString('en-IN')}</span>
    {t.children.length > 0 && <ul className="ml-5 list-disc">{t.children.map((c: any) => <Node key={c.id} t={c} />)}</ul>}</li>;
}

export default function CrmRules() {
  const pipelines = useList<any>(() => api('/crm/pipelines'), []);
  const rules = useList<any>(() => api('/crm/stage-rules'), []);
  const tree = useList<any>(() => api('/crm/territory-tree'), []);
  const { run, note } = useRun(() => { rules.reload(); tree.reload(); });
  const [child, setChild] = useState(''); const [parent, setParent] = useState('');
  const flat = (list: any[]): any[] => list.flatMap((t) => [t, ...flat(t.children)]);
  const all = flat(tree.data ?? []);
  const toggle = (pipelineId: string | null, stage: string, field: string) => {
    const cur: string[] = (rules.data ?? []).find((r: any) => r.pipelineKey === (pipelineId ?? '') && r.stage === stage)?.requiredFields ?? [];
    const requiredFields = cur.includes(field) ? cur.filter((f) => f !== field) : [...cur, field];
    run(() => api('/crm/stage-rules', { method: 'PUT', body: JSON.stringify({ pipelineId: pipelineId ?? undefined, stage, requiredFields }) }));
  };
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Stage rules & territory tree</h1>
      {note}
      {(pipelines.data ?? []).map((p: any) => <Section key={p.id ?? 'default'} title={`${p.name}: what a deal needs before entering each stage`}>
        <table className="w-full rounded-lg bg-white text-sm ring-1 ring-slate-200"><thead className="text-slate-500"><tr><th className="p-2 text-left">Stage</th>{FIELDS.map(([k, label]) => <th key={k} className="p-2">{label}</th>)}</tr></thead>
          <tbody>{p.stages.filter((s: any) => s.key !== 'LOST').map((s: any) => <tr key={s.key} className="border-t"><td className="p-2">{s.name}</td>
            {FIELDS.map(([k, label]) => <td key={k} className="p-2 text-center"><input type="checkbox" aria-label={`${s.name} needs ${label}`} checked={!!(rules.data ?? []).find((r: any) => r.pipelineKey === (p.id ?? '') && r.stage === s.key)?.requiredFields.includes(k)} onChange={() => toggle(p.id, s.key, k)} /></td>)}</tr>)}</tbody></table>
      </Section>)}
      <Section title="Territories">
        {tree.error && <p role="alert" className="text-sm text-red-600">{tree.error}</p>}
        <ul className="text-sm">{(tree.data ?? []).map((t: any) => <Node key={t.id} t={t} />)}</ul>
        <div className="flex flex-wrap items-center gap-2 text-sm">Put
          <select aria-label="Territory" value={child} onChange={(e) => setChild(e.target.value)} className="rounded border border-slate-300 p-1"><option value="">territory…</option>{all.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>under
          <select aria-label="Parent territory" value={parent} onChange={(e) => setParent(e.target.value)} className="rounded border border-slate-300 p-1"><option value="">(top level)</option>{all.filter((t) => t.id !== child).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <button className={btn2} disabled={!child} onClick={() => run(() => api(`/crm/territories/${child}`, { method: 'PATCH', body: JSON.stringify({ parentId: parent || null }) }))}>Move</button></div>
      </Section>
    </div>
  );
}
