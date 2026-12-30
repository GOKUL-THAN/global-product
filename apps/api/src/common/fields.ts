/**
 * The custom-field engine: what a field may be, and whether a value fits its definition.
 * Every write is checked here; the browser only mirrors these rules for convenience.
 */
export const FIELD_TYPES = ['TEXT', 'LONGTEXT', 'NUMBER', 'DATE', 'DATETIME', 'BOOLEAN', 'EMAIL', 'PHONE', 'URL', 'SELECT', 'MULTISELECT'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

/** The field is asked for only when another field holds this value. */
export interface ShowWhen { key: string; equals: string }
export interface FieldDef { key: string; label: string; type: string; required?: boolean; options?: unknown; defaultValue?: unknown; showWhen?: unknown }

type Values = Record<string, unknown>;

const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
const optionsOf = (f: FieldDef) => (Array.isArray(f.options) ? (f.options as string[]) : []);
const calendarDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

/** Says what is wrong with a non-empty value, or null. */
export function valueError(f: FieldDef, v: unknown): string | null {
  const text = (max: number) => (typeof v === 'string' && v.length <= max ? null : `must be text of at most ${max} characters`);
  switch (f.type) {
    case 'TEXT': return text(500);
    case 'LONGTEXT': return text(10_000);
    case 'NUMBER': return typeof v === 'number' && Number.isFinite(v) ? null : 'must be a number';
    case 'BOOLEAN': return typeof v === 'boolean' ? null : 'must be yes or no';
    case 'DATE': return typeof v === 'string' && !Number.isNaN(Date.parse(v.slice(0, 10))) && calendarDay(v.slice(0, 10)) ? null : 'must be a date (YYYY-MM-DD)';
    case 'DATETIME': return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) && !Number.isNaN(Date.parse(v)) ? null : 'must be a date and time';
    case 'EMAIL': return typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'must be an email address';
    case 'PHONE': return typeof v === 'string' && /^\+?[0-9 ()-]{6,20}$/.test(v) ? null : 'must be a phone number';
    // Only web links: a stored "javascript:" link would run when clicked.
    case 'URL': return typeof v === 'string' && v.length <= 2000 && /^https?:\/\/\S+$/i.test(v) ? null : 'must be a link starting with http:// or https://';
    case 'SELECT': return typeof v === 'string' && optionsOf(f).includes(v) ? null : `must be one of: ${optionsOf(f).join(', ')}`;
    case 'MULTISELECT': return Array.isArray(v) && v.every((x) => optionsOf(f).includes(x as string)) && new Set(v).size === v.length ? null : `must be chosen from: ${optionsOf(f).join(', ')}`;
    default: return 'has an unknown type';
  }
}

export function isShown(f: FieldDef, values: Values): boolean {
  const when = f.showWhen as ShowWhen | null | undefined;
  if (!when) return true;
  const v = values[when.key];
  return Array.isArray(v) ? v.includes(when.equals) : String(v ?? '') === when.equals;
}

/** Fills defaults for fields the caller left out. Used when a record is created. */
export function withDefaults(defs: FieldDef[], values: Values | undefined): Values {
  const out: Values = { ...(values ?? {}) };
  for (const f of defs) if (out[f.key] === undefined && !empty(f.defaultValue)) out[f.key] = f.defaultValue;
  return out;
}

/** The first problem with a record's custom values, or null. Stored values of deleted fields are not the caller's to send. */
export function recordError(defs: FieldDef[], values: Values, requireAll: boolean): string | null {
  for (const k of Object.keys(values)) if (!defs.some((f) => f.key === k)) return `Unknown custom field "${k}"`;
  for (const f of defs) {
    const v = values[f.key];
    if (empty(v)) {
      if (f.required && requireAll && isShown(f, values)) return `Custom field "${f.label}" is required`;
      continue;
    }
    const problem = valueError(f, v);
    if (problem) return `Custom field "${f.label}" ${problem}`;
  }
  return null;
}

/** Checks a new definition against the fields already defined for the same record type. */
export function definitionError(f: FieldDef, others: FieldDef[]): string | null {
  const options = optionsOf(f);
  if (f.type === 'SELECT' || f.type === 'MULTISELECT') {
    if (!options.length) return 'Add at least one option';
    if (options.length > 100 || options.some((o) => typeof o !== 'string' || !o.trim() || o.length > 80 || /[\r\n]/.test(o))) return 'Options must be 1–80 characters, at most 100 of them';
    if (new Set(options).size !== options.length) return 'Options must be different from each other';
  } else if (options.length) return 'Only dropdown fields take options';
  if (!empty(f.defaultValue)) {
    const problem = valueError(f, f.defaultValue);
    if (problem) return `The default value ${problem}`;
  }
  const when = f.showWhen as ShowWhen | null | undefined;
  if (when) {
    const on = others.find((o) => o.key === when.key);
    if (!on) return `"Show when" refers to an unknown field "${when.key}"`;
    const fits = on.type === 'BOOLEAN' ? ['true', 'false'].includes(when.equals) : on.type === 'SELECT' || on.type === 'MULTISELECT' ? optionsOf(on).includes(when.equals) : true;
    if (!fits) return `"${when.equals}" is not a value "${on.label}" can have`;
  }
  return null;
}
