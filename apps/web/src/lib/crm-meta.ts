import { api } from './api';
import type { Field } from '@/components/ui';
import { useList } from '@/components/ui';

export type Entity = 'lead' | 'contact' | 'account' | 'deal';
export const PLURAL: Record<Entity, string> = { lead: 'leads', contact: 'contacts', account: 'accounts', deal: 'deals' };
export const ENTITY_OF: Record<string, Entity> = { leads: 'lead', contacts: 'contact', accounts: 'account', deals: 'deal' };

export interface CustomDef { id: string; entity: Entity; key: string; label: string; type: 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN'; required: boolean }

/** Custom-field definitions for an entity, converted to form fields named `cf_<key>`. */
export function useCustomFields(entity: Entity) {
  const { data } = useList<CustomDef[]>(() => api('/crm/custom-fields'), []);
  const defs = (data ?? []).filter((d) => d.entity === entity);
  const fields: Field[] = defs.map((d) => ({
    name: `cf_${d.key}`, label: d.label, required: d.required,
    type: d.type === 'NUMBER' ? 'number' : d.type === 'DATE' ? 'date' : d.type === 'BOOLEAN' ? 'select' : 'text',
    ...(d.type === 'BOOLEAN' ? { options: [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }] } : {}),
  }));
  return { defs, fields };
}

/** Splits form values into core props and a typed `custom` object. */
export function splitCustom(v: Record<string, string>, defs: CustomDef[]) {
  const core: Record<string, unknown> = {}; const custom: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    if (!k.startsWith('cf_')) { core[k] = val; continue; }
    const d = defs.find((x) => x.key === k.slice(3)); if (!d) continue;
    custom[d.key] = d.type === 'NUMBER' ? Number(val) : d.type === 'BOOLEAN' ? val === 'true' : val;
  }
  return { ...core, ...(Object.keys(custom).length ? { custom } : {}) };
}
export function customInitial(custom: Record<string, unknown> | null | undefined) {
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(custom ?? {})) o[`cf_${k}`] = v == null ? '' : String(v).slice(0, 10) === v && /^\d{4}-\d\d-\d\d/.test(String(v)) ? String(v).slice(0, 10) : String(v);
  return o;
}
