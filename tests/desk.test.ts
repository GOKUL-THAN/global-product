import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyTotals, parseCards, slotTimes, standing } from '../src/lib/deskTypes';

test('meeting times run back to back and stop at midnight', () => {
  assert.deepEqual(slotTimes('17:00', 15, 3), ['17:00', '17:15', '17:30']);
  assert.deepEqual(slotTimes('23:00', 30, 4), ['23:00', '23:30']);
});

test('monthly totals balance fees against expenses, newest first', () => {
  const rows = monthlyTotals([{ month: '2026-11', paise: 500 }, { month: '2026-12', paise: 100 }], [{ month: '2026-12', paise: 300 }]);
  assert.deepEqual(rows.map((r) => [r.month, r.net]), [['2026-12', -200], ['2026-11', 500]]);
});

test('flashcard lines need both a question and an answer', () => {
  assert.deepEqual(parseCards('Unit of force | newton\nno answer |\njust text\n a | b | c '), [{ front: 'Unit of force', back: 'newton' }, { front: 'a', back: 'b | c' }]);
});

test('rank shares places for equal scores', () => {
  assert.deepEqual(standing(80, [90, 80, 80, 50]), { rank: 2, total: 4, percentile: 33, average: 75, top: 90 });
  assert.equal(standing(70, [70]).percentile, null);
});
