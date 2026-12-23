export interface Hours { days: number[]; startMinute: number; endMinute: number; timeZone: string; holidays?: Set<string> }

/** Calendar date, weekday (0 = Sunday) and minute of day as seen on a wall clock in the zone. */
function wall(d: Date, timeZone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), minute: Number(p.hour) * 60 + Number(p.minute) };
}

/**
 * Adds working minutes to a moment: only time inside opening hours on working, non-holiday days counts.
 * Walks in blocks of at most one opening window, so it stays correct across daylight-saving changes.
 */
export function addBusinessMinutes(from: Date, minutes: number, h: Hours): Date {
  if (!h.days.length || h.endMinute <= h.startMinute) return new Date(from.getTime() + minutes * 60000);
  let t = from.getTime(); let left = minutes;
  for (let guard = 0; guard < 5000; guard++) {
    const w = wall(new Date(t), h.timeZone);
    const open = h.days.includes(w.day) && !h.holidays?.has(w.date);
    if (open && w.minute >= h.startMinute && w.minute < h.endMinute) {
      const available = h.endMinute - w.minute;
      if (left <= available) return new Date(t + left * 60000);
      left -= available; t += available * 60000;
    } else if (open && w.minute < h.startMinute) t += (h.startMinute - w.minute) * 60000;
    else t += (1440 - w.minute + h.startMinute) * 60000; // next day's opening
  }
  return new Date(t + left * 60000);
}
