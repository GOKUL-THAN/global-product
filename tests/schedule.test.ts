import test from 'node:test';
import assert from 'node:assert/strict';
import { upcomingDays, weekdayOf } from '../src/lib/schedule';

test('days are counted in India, not in the server time zone', () => {
  // 20:00 UTC is already the next day in India.
  const days = upcomingDays(new Date('2026-12-31T20:00:00Z'), 3);
  assert.deepEqual(days, ['2027-01-01', '2027-01-02', '2027-01-03']);
});

test('weekdays match the timetable numbering, Monday 1 to Sunday 7', () => {
  assert.equal(weekdayOf('2026-12-28'), 1);
  assert.equal(weekdayOf('2027-01-03'), 7);
});
