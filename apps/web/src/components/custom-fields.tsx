'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn2, type Column, errMsg, FormModal, useList } from '@/components/ui';
import { downloadCsv } from '@/lib/download';
import { useMe } from '@/lib/me';
import { customInitial, FIELD_TYPES, newDefinition, splitCustom, toFields, type CustomDef } from '@/lib/crm-meta';

const READ = { invoice: 'books.read', product: 'inventory.read', ticket: 'desk.read', employee: 'people.admin' } as const;
const shown = (v: unknown) => [v ?? '—'].flat().map((x) => (x === true ? 'Yes' : x === false ? 'No' : String(x))).join(', ');
const ADMIN = { invoice: 'books.admin', product: 'inventory.admin', ticket: 'desk.admin', employee: 'people.admin' } as const;
const WRITE = { invoice: 'books.write', product: 'inventory.write', ticket: 'desk.write', employee: 'people.admin' } as const;
export type CustomRecordKind = keyof typeof ADMIN;

/** One list column per custom field, for the records on this page. */
export function useCustomColumns<T extends { id: string }>(entity: CustomRecordKind | null, rows: T[] | undefined): Column<T>[] {
  const allowed = useMe().permissions; const ids = (rows ?? []).map((r) => r.id).join(',');
  const { data } = useList<{ fields: CustomDef[]; values: Record<string, Record<string, unknown>> } | null>(
    async () => (entity && ids && allowed.includes(READ[entity]) ? api(`/custom-fields/${entity}/columns?ids=${ids}`) : null), [entity, ids]);
  return (data?.fields ?? []).map((f) => ({ key: `cf_${f.key}`, header: f.label, cell: (r: T) => shown(data!.values[r.id]?.[f.key]) }));
}

/** Downloads the list as CSV, custom fields included. */
export function ExportButton({ entity }: { entity: 'invoice' | 'ticket' | 'employee' }) {
  const allowed = useMe().permissions.includes(READ[entity]); const [err, setErr] = useState('');
  if (!allowed) return null;
  return <span><button type="button" className={btn2} onClick={() => { setErr(''); downloadCsv(`/custom-fields/${entity}/export`, `${entity}s.csv`).catch((e) => setErr(errMsg(e))); }}>Export CSV</button>{err && <span role="alert" className="ml-2 text-sm text-red-600">{err}</span>}</span>;
}

/** The organization's own fields on one record. Administrators add and remove fields here too. */
export function CustomFields({ entity, recordId }: { entity: CustomRecordKind; recordId: string }) {
  const me = useMe(); const canAdmin = me.permissions.includes(ADMIN[entity]); const canWrite = me.permissions.includes(WRITE[entity]);
  const { data, error, reload } = useList<{ fields: CustomDef[]; saved: boolean; values: Record<string, unknown> }>(() => api(`/custom-fields/${entity}/records/${recordId}`), [entity, recordId]);
  const [modal, setModal] = useState<'values' | 'field' | null>(null); const [err, setErr] = useState('');
  if (error) return <p role="alert" className="text-sm text-red-600">{error}</p>;
  if (!data || (!data.fields.length && !canAdmin)) return null;
  const defaults = data.saved ? data.values : Object.fromEntries(data.fields.filter((f) => f.defaultValue != null).map((f) => [f.key, f.defaultValue]));
  const remove = async (f: CustomDef) => {
    if (!confirm(`Delete field "${f.label}" from every ${entity}? Stored values are no longer shown.`)) return;
    setErr('');
    try { await api(`/custom-fields/${entity}/${f.id}`, { method: 'DELETE' }); reload(); } catch (e) { setErr(errMsg(e)); }
  };
  return (
    <section aria-label="Custom fields" className="space-y-2 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">Custom fields</h2>
        <span className="space-x-2">{canWrite && !!data.fields.length && <button className={btn2} onClick={() => setModal('values')}>Edit fields</button>}{canAdmin && <button className={btn2} onClick={() => setModal('field')}>Add field</button>}</span></div>
      {!data.fields.length && <p className="text-slate-500">No custom fields yet. Fields you add appear on every {entity}.</p>}
      <dl className="grid gap-2 sm:grid-cols-2">{data.fields.map((f) => <div key={f.id}><dt className="text-xs text-slate-500">{f.label}{canAdmin && <button className="ml-2 text-red-600" aria-label={`Delete field ${f.label}`} onClick={() => remove(f)}>✕</button>}</dt><dd>{shown(data.values[f.key])}</dd></div>)}</dl>
      {err && <p role="alert" className="text-red-600">{err}</p>}
      {modal === 'values' && <FormModal title="Edit custom fields" onClose={() => setModal(null)} initial={customInitial(defaults)} fields={toFields(data.fields)}
        onSubmit={async (v) => { await api(`/custom-fields/${entity}/records/${recordId}`, { method: 'PUT', body: JSON.stringify({ values: (splitCustom(v, data.fields) as any).custom ?? {} }) }); reload(); }} />}
      {modal === 'field' && <FormModal title="New custom field" onClose={() => setModal(null)} onSubmit={async (v) => { await post(`/custom-fields/${entity}`, newDefinition(v)); reload(); }}
        fields={[{ name: 'label', label: 'Label', required: true }, { name: 'key', label: 'Key (lowercase_snake_case)', required: true },
          { name: 'type', label: 'Type', type: 'select', required: true, options: FIELD_TYPES.map((t) => ({ value: t, label: t })) },
          { name: 'options', label: 'Options, one per line (dropdowns only)', type: 'textarea' }, { name: 'defaultValue', label: 'Default value (optional)' }, { name: 'showKey', label: 'Show only when this field key…' }, { name: 'showEquals', label: '…has this value' },
          { name: 'required', label: 'Required?', type: 'select', required: true, options: [{ value: 'false', label: 'No' }, { value: 'true', label: 'Yes' }] }]} />}
    </section>
  );
}
