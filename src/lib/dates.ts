/** Portal dates are always shown in Indian time, whatever the server's time zone is. */
const TIME_ZONE = 'Asia/Kolkata';

export function formatDate(value: Date | string, options: Intl.DateTimeFormatOptions = {}): string {
  return new Date(value).toLocaleDateString('en-IN', { timeZone: TIME_ZONE, ...options });
}

export function formatDateTime(value: Date | string): string {
  return new Date(value).toLocaleString('en-IN', { timeZone: TIME_ZONE, dateStyle: 'medium', timeStyle: 'short' });
}

/** Today's date in India as YYYY-MM-DD, for date inputs. */
export function todayIST(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
}
