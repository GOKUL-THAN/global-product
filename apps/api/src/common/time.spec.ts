import { dayIn, inrText, isTimeZone, wallClock, zonedInstant } from './time';

describe('time zone helpers', () => {
  it('cuts the date in the zone, and follows daylight saving when turning local times into instants', () => {
    const at = new Date('2027-01-01T20:00:00Z');
    expect(dayIn('Asia/Kolkata', at)).toBe('2027-01-02');
    expect(dayIn('America/New_York', at)).toBe('2027-01-01');
    expect(wallClock(at, 'Asia/Kolkata')).toEqual({ date: '2027-01-02', minute: 90 });
    // London is UTC in winter and UTC+1 in summer.
    expect(zonedInstant('2027-01-15', 540, 'Europe/London')!.toISOString()).toBe('2027-01-15T09:00:00.000Z');
    expect(zonedInstant('2027-07-15', 540, 'Europe/London')!.toISOString()).toBe('2027-07-15T08:00:00.000Z');
    // 28 March 2027: 01:00 to 02:00 does not exist. 31 October 2027: 01:30 happens twice; the first is meant.
    expect(zonedInstant('2027-03-28', 90, 'Europe/London')).toBeNull();
    expect(zonedInstant('2027-10-31', 90, 'Europe/London')!.toISOString()).toBe('2027-10-31T00:30:00.000Z');
    expect(zonedInstant('2027-01-15', 1440, 'Asia/Kolkata')!.toISOString()).toBe('2027-01-15T18:30:00.000Z');
    expect(isTimeZone('Asia/Kolkata')).toBe(true);
    for (const bad of ['Mars/Base', '+05:30', '', 'x'.repeat(80), 5]) expect(isTimeZone(bad)).toBe(false);
    expect(inrText(12345678n)).toBe('₹1,23,456.78');
  });
});
