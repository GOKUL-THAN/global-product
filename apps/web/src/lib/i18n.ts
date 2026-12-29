/**
 * The English text is the key: `t('Add team')`. English needs no message file, so English screens cannot drift from the code.
 * Values go in braces: `t('{count} records', { count })`. A message file may give plural forms as { one, two, few, many, other }.
 * Call t() while rendering, never at module level: the language is loaded after the modules are.
 */
export const LOCALES = { en: 'English', hi: 'हिन्दी', ar: 'العربية' } as const;
export type Locale = keyof typeof LOCALES;
type Messages = Record<string, string | Record<string, string>>;

let locale: Locale = 'en';
let messages: Messages = {};
export const getLocale = () => locale;
export const isRtl = (l: Locale = locale) => l === 'ar';
const known = (v: unknown): v is Locale => typeof v === 'string' && v in LOCALES;

export function t(text: string, vars?: Record<string, string | number>): string {
  let entry = messages[text];
  if (entry && typeof entry !== 'string') entry = entry[new Intl.PluralRules(locale).select(Number(vars?.count ?? 0))] ?? entry.other;
  const out = typeof entry === 'string' ? entry : text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : out;
}

/** The choice made on this device, otherwise the browser's language, otherwise English. */
export function chosenLocale(): Locale {
  const saved = localStorage.getItem('gm_locale');
  if (known(saved)) return saved;
  const browser = navigator.language.slice(0, 2);
  return known(browser) ? browser : 'en';
}

export async function activate(next: Locale) {
  messages = next === 'en' ? {} : (await (next === 'hi' ? import('@/messages/hi') : import('@/messages/ar'))).default;
  locale = next;
  document.documentElement.lang = next;
  document.documentElement.dir = isRtl(next) ? 'rtl' : 'ltr';
}

/** Reloads, so every screen is drawn again in the new language. */
export function changeLocale(next: Locale) {
  localStorage.setItem('gm_locale', next);
  location.reload();
}
