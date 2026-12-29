import hi from './hi';
import ar from './ar';

/**
 * The English text is the key, so no service changes when a message is translated. A key may hold {placeholders},
 * which match the parts that vary: "Cannot delete {name}: it has {count} records".
 */
export const LOCALES = ['en', 'hi', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];
export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);
/** The first language of an Accept-Language header that we have. */
export function localeOf(header: string | undefined | null): Locale {
  for (const part of (header ?? '').split(',')) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (isLocale(code)) return code;
  }
  return 'en';
}

interface Catalog { exact: Map<string, string>; patterns: { re: RegExp; names: string[]; out: string }[] }
const build = (messages: Record<string, unknown>): Catalog => {
  const exact = new Map<string, string>(), patterns: (Catalog['patterns'][number] & { weight: number })[] = [];
  for (const [key, value] of Object.entries(messages)) {
    if (typeof value !== 'string') continue;
    const parts = key.split(/\{(\w+)\}/);
    if (parts.length === 1) { exact.set(key, value); continue; }
    const source = parts.map((p, i) => (i % 2 ? '(.+?)' : p.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&'))).join('');
    patterns.push({ re: new RegExp(`^${source}$`), names: parts.filter((_, i) => i % 2), out: value, weight: parts.filter((_, i) => !(i % 2)).join('').length });
  }
  // The most specific pattern is tried first.
  return { exact, patterns: patterns.sort((a, b) => b.weight - a.weight) };
};
const catalogs: Record<Exclude<Locale, 'en'>, Catalog> = { hi: build(hi), ar: build(ar) };

function line(text: string, c: Catalog): string {
  const found = c.exact.get(text);
  if (found !== undefined) return found;
  for (const p of c.patterns) {
    const m = p.re.exec(text);
    if (m) return p.out.replace(/\{(\w+)\}/g, (all, name) => { const i = p.names.indexOf(name); return i < 0 ? all : c.exact.get(m[i + 1]) ?? m[i + 1]; });
  }
  return text;
}
/** Text we do not know is returned unchanged. Several lines are translated one by one. */
export function translate(text: string, locale: Locale): string {
  if (locale === 'en') return text;
  const c = catalogs[locale];
  return c.exact.get(text) ?? text.split('\n').map((l) => line(l, c)).join('\n');
}
