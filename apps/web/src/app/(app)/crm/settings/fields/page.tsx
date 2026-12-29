'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, DataTable, errMsg, FormModal, useList } from '@/components/ui';
import { FIELD_TYPES, newDefinition, type CustomDef } from '@/lib/crm-meta';

import { useMe } from '@/lib/me';

export default function CustomFields() {
  const canAdmin = useMe().permissions.includes('crm.admin');
  const { data, error, reload } = useList(() => api('/crm/custom-fields'), []); const [creating, setCreating] = useState(false); const [msg, setMsg] = useState('');
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">CRM custom fields</h1>{canAdmin && <button className={btn} onClick={() => setCreating(true)}>New field</button>}</div>
      <p className="text-sm text-slate-600">Custom fields appear in the create and edit forms and on record pages.</p>
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      <DataTable rows={data ?? null} error={error} empty="No custom fields defined"
        columns={[{ header: 'Applies to', cell: (f: any) => f.entity }, { header: 'Label', cell: (f: any) => f.label }, { header: 'Key', cell: (f: any) => f.key }, { header: 'Type', cell: (f: any) => f.type }, { header: 'Required', cell: (f: any) => (f.required ? 'Yes' : 'No') },
          { header: 'Rules', cell: (f: CustomDef) => [f.options?.join(' / '), f.defaultValue != null && `default: ${String(f.defaultValue)}`, f.showWhen && `shown when ${f.showWhen.key} = ${f.showWhen.equals}`].filter(Boolean).join('; ') || '—' },
          { header: '', cell: (f: any) => canAdmin && <button className="text-red-600" onClick={async () => { if (!confirm(`Delete field "${f.label}"? Stored values stay in records but are no longer shown.`)) return; try { await api(`/crm/custom-fields/${f.id}`, { method: 'DELETE' }); reload(); } catch (e) { setMsg(errMsg(e)); } }}>Delete</button> }]} />
      {creating && <FormModal title="New custom field" onClose={() => setCreating(false)} onSubmit={async (v) => { await post('/crm/custom-fields', newDefinition(v)); reload(); }}
        fields={[{ name: 'entity', label: 'Applies to', type: 'select', required: true, options: ['lead', 'contact', 'account', 'deal'].map((e) => ({ value: e, label: e })) }, { name: 'label', label: 'Label', required: true }, { name: 'key', label: 'Key (lowercase_snake_case)', required: true },
          { name: 'type', label: 'Type', type: 'select', required: true, options: FIELD_TYPES.map((e) => ({ value: e, label: e })) },
          { name: 'options', label: 'Options, one per line (dropdowns only)', type: 'textarea' }, { name: 'defaultValue', label: 'Default value (optional)' }, { name: 'showKey', label: 'Show only when this field key…' }, { name: 'showEquals', label: '…has this value' }, { name: 'required', label: 'Required?', type: 'select', required: true, options: [{ value: 'false', label: 'No' }, { value: 'true', label: 'Yes' }] }]} />}
    </div>
  );
}
