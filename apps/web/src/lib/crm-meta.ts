import { api } from './api';
import type { Field } from '@/components/ui';
import { useList } from '@/components/ui';

export type Entity = 'lead' | 'contact' | 'account' | 'deal';
export const PLURAL: Record<Entity, string> = { lead: 'leads', contact: 'contacts', account: 'accounts', deal: 'deals' };
export const ENTITY_OF: Record<string, Entity> = { leads: 'lead', contacts: 'contact', accounts: 'account', deals: 'deal' };

export const FIELD_TYPES = ['TEXT', 'LONGTEXT', 'NUMBER', 'DATE', 'DATETIME', 'BOOLEAN', 'EMAIL', 'PHONE', 'URL', 'SELECT', 'MULTISELECT'] as const;
export interface CustomDef { id: string; entity: Entity; key: string; label: string; type: (typeof FIELD_TYPES)[number]; required: boolean; options: string[] | null; defaultValue: unknown; showWhen: { key: string; equals: string } | null }
const INPUT: Record<CustomDef['type'], Field['type']> = { TEXT: 'text', LONGTEXT: 'textarea', NUMBER: 'number', DATE: 'date', DATETIME: 'datetime-local', BOOLEAN: 'select', EMAIL: 'email', PHONE: 'tel', URL: 'url', SELECT: 'select', MULTISELECT: 'multiselect' };

/** Custom-field definitions for an entity, converted to form fields named `cf_<key>`. */
export function useCustomFields(entity: Entity) {
  const { data } = useList<CustomDef[]>(() => api('/crm/custom-fields'), []);
  const defs = (data ?? []).filter((d) => d.entity === entity);
  return { defs, fields: toFields(defs) };
}

export function toFields(defs: CustomDef[]): Field[] {
  return defs.map((d) => ({
    name: `cf_${d.key}`, label: d.label, required: d.required, type: INPUT[d.type],
    ...(d.type === 'BOOLEAN' ? { options: [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }] } : {}),
    ...(d.options ? { options: d.options.map((o) => ({ value: o, label: o })) } : {}),
    ...(d.showWhen ? { showWhen: { name: `cf_${d.showWhen.key}`, equals: d.showWhen.equals } } : {}),
  }));
}

/** Turns the new-field form's text into the definition the API expects. */
export function newDefinition(v: Record<string, string>) {
  const { options, defaultValue, showKey, showEquals, required, ...rest } = v;
  const typed = defaultValue === undefined ? undefined : v.type === 'NUMBER' ? Number(defaultValue) : v.type === 'BOOLEAN' ? defaultValue.toLowerCase() === 'yes' || defaultValue === 'true' : v.type === 'MULTISELECT' ? defaultValue.split(',').map((x) => x.trim()) : defaultValue;
  return {
    ...rest, required: required === 'true', defaultValue: typed,
    ...(options ? { options: options.split('\n').map((x) => x.trim()).filter(Boolean) } : {}),
    ...(showKey ? { showWhen: { key: showKey, equals: showEquals ?? '' } } : {}),
  };
}

/** Splits form values into core props and a typed `custom` object. */
export function splitCustom(v: Record<string, string>, defs: CustomDef[]) {
  const core: Record<string, unknown> = {}; const custom: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    if (!k.startsWith('cf_')) { core[k] = val; continue; }
    const d = defs.find((x) => x.key === k.slice(3)); if (!d) continue;
    custom[d.key] = d.type === 'NUMBER' ? Number(val) : d.type === 'BOOLEAN' ? val === 'true' : d.type === 'MULTISELECT' ? val.split('\n') : val;
  }
  return { ...core, ...(Object.keys(custom).length ? { custom } : {}) };
}
export function customInitial(custom: Record<string, unknown> | null | undefined) {
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(custom ?? {})) o[`cf_${k}`] = v == null ? '' : Array.isArray(v) ? v.join('\n') : String(v).slice(0, 10) === v && /^\d{4}-\d\d-\d\d/.test(String(v)) ? String(v).slice(0, 10) : String(v);
  return o;
}
