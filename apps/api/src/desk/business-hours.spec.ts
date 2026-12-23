import { addBusinessMinutes } from './business-hours';

const h = { days: [1, 2, 3, 4, 5], startMinute: 9 * 60, endMinute: 17 * 60, timeZone: 'Asia/Kolkata' };
const ist = (s: string) => new Date(`${s}+05:30`);

describe('addBusinessMinutes', () => {
  it('counts only opening hours', () => {
    expect(addBusinessMinutes(ist('2030-01-07T10:00:00'), 60, h)).toEqual(ist('2030-01-07T11:00:00'));
    expect(addBusinessMinutes(ist('2030-01-07T16:30:00'), 60, h)).toEqual(ist('2030-01-08T09:30:00'));
    expect(addBusinessMinutes(ist('2030-01-07T07:00:00'), 30, h)).toEqual(ist('2030-01-07T09:30:00'));
  });
  it('skips weekends and holidays', () => {
    expect(addBusinessMinutes(ist('2030-01-11T16:00:00'), 120, h)).toEqual(ist('2030-01-14T10:00:00'));
    expect(addBusinessMinutes(ist('2030-01-11T16:00:00'), 120, { ...h, holidays: new Set(['2030-01-14']) })).toEqual(ist('2030-01-15T10:00:00'));
  });
});
