import test from 'node:test';
import assert from 'node:assert/strict';
import { toCsv } from '../src/lib/csv';
import { leaveDateError } from '../src/lib/leave';

test('leave dates must be in order, current and at most 31 days', () => {
  assert.equal(leaveDateError('2027-01-05', '2027-01-06', '2027-01-01'), null);
  assert.ok(leaveDateError('2027-01-06', '2027-01-05', '2027-01-01'));
  assert.ok(leaveDateError('2026-12-01', '2026-12-02', '2027-01-01'));
  assert.ok(leaveDateError('2027-01-01', '2027-03-01', '2027-01-01'));
});

test('exports quote separators and keep formulas as plain text', () => {
  const csv = toCsv(['a', 'b'], [['=1+1', 'x,"y"'], [-5, null]]);
  assert.equal(csv.slice(1), 'a,b\r\n\'=1+1,"x,""y"""\r\n-5,');
});
