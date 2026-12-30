/**
 * Time zones and business dates. A "business date" (today, due date, month) is the calendar date in the
 * organization's zone, stored as UTC midnight in @db.Date columns. Timestamps are stored in UTC.
 */
import type { PrismaClient } from '@prisma/client';

type OrgReader = { organization: Pick<PrismaClient['organization'], 'findUnique'> };

/** Used when an organization has not chosen a zone. */
export const defaultZone = () => process.env.ORG_TIMEZONE || 'Asia/Kolkata';

export function isTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !/^[A-Za-z][A-Za-z0-9_+\-/]{0,59}$/.test(zone)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; }
}

export async function orgZone(db: OrgReader, organizationId: string): Promise<string> {
  const o = await db.organization.findUnique({ where: { id: organizationId }, select: { timeZone: true } });
  return o?.timeZone || defaultZone();
}

/** Wall clock at `at` in a zone: the date (YYYY-MM-DD) and the minute of that day. */
export function wallClock(at: Date, zone: string): { date: string; minute: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
}

export const dayIn = (zone: string, at = new Date()) => wallClock(at, zone).date;
/** The date in a zone as UTC midnight, the form date columns are compared in. */
export const dateIn = (zone: string, at = new Date()) => new Date(`${dayIn(zone, at)}T00:00:00Z`);
export const orgDay = async (db: OrgReader, organizationId: string, at = new Date()) => dayIn(await orgZone(db, organizationId), at);
export const orgDate = async (db: OrgReader, organizationId: string, at = new Date()) => dateIn(await orgZone(db, organizationId), at);
/** The latest date it can be anywhere (UTC+14): for sweeps that then check each organization's own date. */
export const latestDate = (at = new Date()) => dateIn('Pacific/Kiritimati', at);

/**
 * The instant at which clocks in `zone` show `date` + `minute` (minute 1440 is the next midnight).
 * Returns null for a time the clocks skip (spring forward); a repeated time (autumn) means the first one.
 */
export function zonedInstant(date: string, minute: number, zone: string): Date | null {
  const wall = Date.parse(`${date}T00:00:00Z`) + minute * 60_000;
  const offset = (at: number) => {
    const w = wallClock(new Date(at), zone);
    return Date.parse(`${w.date}T00:00:00Z`) + w.minute * 60_000 - at;
  };
  // Offsets on either side of any transition near this time.
  const found = [...new Set([offset(wall - 86_400_000), offset(wall + 86_400_000)])]
    .map((o) => wall - o).filter((at) => at + offset(at) === wall);
  return found.length ? new Date(Math.min(...found)) : null;
}

/** Rupees as written inside server messages. Screens format money in the web app. */
export const inrText = (paise: number | bigint) => `₹${(Number(paise) / 100).toLocaleString('en-IN')}`;
