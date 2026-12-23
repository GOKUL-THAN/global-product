/** Calendar arithmetic for billing periods. Dates are UTC midnight values representing a calendar day. */
export const MONTHS: Record<string, number> = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };

/** Same day n months later, or the month's last day when it is shorter (31 Jan → 28 Feb). */
export function addMonths(d: Date, n: number) {
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d.getUTCDate(), last));
  return first;
}
/** Always counted from the start date, so a short month never shifts later periods. */
export const periodStart = (start: Date, interval: string, cycle: number) => addMonths(start, MONTHS[interval] * cycle);
