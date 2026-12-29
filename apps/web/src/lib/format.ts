/** Money, numbers, dates and times in the reader's language. English output is what the screens showed before. */
import { getLocale } from './i18n';

const INTL = { en: 'en-IN', hi: 'hi-IN', ar: 'ar-u-nu-latn' } as const;
export const intlLocale = () => INTL[getLocale()];
const deviceOr = () => (getLocale() === 'en' ? undefined : intlLocale());

/** The person's (or organization's) time zone; unset means the device's. */
let timeZone: string | undefined;
export function setTimeZone(zone: string | null | undefined) { timeZone = zone || undefined; }

export const money = (paise: number) => new Intl.NumberFormat(intlLocale(), { style: 'currency', currency: 'INR', minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100);
export const num = (n: number) => n.toLocaleString(intlLocale());

/** A calendar date such as an invoice date. It has no time zone, so it is never shifted. */
export function fmtDate(value: string | Date | null | undefined) {
  if (!value) return '';
  const iso = typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);
  return getLocale() === 'en' ? iso : new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(iso));
}
/** A moment in time, shown in the reader's time zone. */
export const fmtDateTime = (value: string | Date, options: Intl.DateTimeFormatOptions = {}) => new Date(value).toLocaleString(deviceOr(), { timeZone, ...options });
export const fmtDay = (value: string | Date, options: Intl.DateTimeFormatOptions = {}) => new Date(value).toLocaleDateString(deviceOr(), { timeZone, ...options });
export const fmtTime = (value: string | Date, options: Intl.DateTimeFormatOptions = {}) => new Date(value).toLocaleTimeString(deviceOr(), { timeZone, ...options });
