/**
 * The one place screens format money, numbers, dates and times.
 *
 * Timestamps are shown in the person's time zone, else the organization's, else the device's.
 * Date-only values (issue date, due date, holiday) name a calendar day and are never shifted by a zone.
 * "Today" is the organization's day, so forms agree with what the API accepts.
 */
export const LOCALE = 'en-IN';

let zones: { display?: string; business?: string } = {};
/** Set by the signed-in layout; cleared on sign-out. */
export function setTimeZones(user?: string | null, organization?: string | null, business?: string | null) {
  zones = { display: user || organization || undefined, business: business || undefined };
}
export const displayZone = () => zones.display ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
export const timeZoneOptions = (): string[] => ['UTC', ...((Intl as any).supportedValuesOf?.('timeZone') ?? ['Asia/Kolkata']).filter((z: string) => z !== 'UTC')];

/** Minor units (paise) to money. Whole amounts have no decimals. */
export const money = (minor: number, currency = 'INR') => {
  const digits = minor % 100 ? 2 : 0;
  return new Intl.NumberFormat(LOCALE, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(minor / 100);
};
export const inr = (paise: number) => money(paise);
export const formatNumber = (n: number) => n.toLocaleString(LOCALE);

type When = string | number | Date | null | undefined;
const show = (v: When, options: Intl.DateTimeFormatOptions, zone: string | undefined) => {
  if (v === null || v === undefined || v === '') return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : new Intl.DateTimeFormat(LOCALE, { ...options, timeZone: zone }).format(d);
};
const DATE = { day: 'numeric', month: 'short', year: 'numeric' } as const;
const TIME = { hour: '2-digit', minute: '2-digit' } as const;

/** A date-only value: "2027-01-05" or the UTC midnight the API sends for it. */
export const formatDay = (v: When) => show(typeof v === 'string' ? v.slice(0, 10) : v, DATE, 'UTC');
/** The date on which a moment falls. */
export const formatDate = (v: When) => show(v, DATE, zones.display);
export const formatDateTime = (v: When) => show(v, { ...DATE, ...TIME }, zones.display);
export const formatTime = (v: When) => show(v, TIME, zones.display);
export const formatMonth = (v: string) => show(`${v.slice(0, 7)}-01`, { month: 'short', year: '2-digit' }, 'UTC');

const parts = (at: Date, zone: string | undefined) => Object.fromEntries(
  new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(at).map((p) => [p.type, p.value]));
/** YYYY-MM-DD of a moment in the organization's zone. */
export const isoDay = (at: Date = new Date()) => { const p = parts(at, zones.business ?? zones.display); return `${p.year}-${p.month}-${p.day}`; };
export const todayISO = () => isoDay();
export const thisMonth = () => isoDay().slice(0, 7);
export const isoDaysFromToday = (days: number) => new Date(Date.parse(`${isoDay()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The value of a datetime-local input, read in the zone times are shown in, as an ISO instant. */
export function fromLocalInput(value: string): string {
  if (!zones.display) return new Date(value).toISOString();
  const wall = Date.parse(`${value.slice(0, 16)}:00Z`);
  const offset = (at: number) => { const p = parts(new Date(at), zones.display); return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - at; };
  return new Date(wall - offset(wall - offset(wall))).toISOString();
}
