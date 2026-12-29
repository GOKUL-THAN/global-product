import test from 'node:test';
import assert from 'node:assert/strict';
import { blendScore, computePulse, forecastNext, levelFor, streakDays, type PulseInput } from '../src/lib/pulse';

const empty: PulseInput = { attendance: [], attempts: [], submissions: [], assignmentsDue: 0, assignmentsOverdue: 0, courseProgress: [], openDoubts: 0 };
const now = new Date('2026-06-10T12:00:00+05:30');
const on = (day: string) => new Date(`${day}T12:00:00+05:30`);

test('no records gives no score rather than a guess', () => {
  const pulse = computePulse(empty, now);
  assert.equal(pulse.score, null);
  assert.equal(pulse.level, 'new');
  assert.equal(pulse.forecast, null);
});

test('a fresh enrolment alone does not mark a student as struggling', () => {
  assert.equal(computePulse({ ...empty, courseProgress: [0] }, now).score, null);
});

test('missing factors are left out of the weighted score', () => {
  assert.equal(blendScore([{ value: 80, weight: 30 }, { value: null, weight: 70 }]), 80);
  assert.equal(levelFor(70), 'on-track');
  assert.equal(levelFor(69), 'watch');
  assert.equal(levelFor(49), 'at-risk');
});

test('excused classes do not count against attendance', () => {
  const pulse = computePulse({ ...empty, attendance: [
    { date: on('2026-06-09'), status: 'PRESENT' }, { date: on('2026-06-08'), status: 'ABSENT' }, { date: on('2026-06-07'), status: 'EXCUSED' },
  ] }, now);
  assert.equal(pulse.attendanceRate, 50);
  assert.ok(pulse.signals.some((s) => s.tone === 'bad'));
});

test('forecast follows the trend and stays within 0 to 100', () => {
  assert.equal(forecastNext([50, 60]), null);
  assert.deepEqual(forecastNext([50, 60, 70]), { next: 80, trend: 'up' });
  assert.deepEqual(forecastNext([90, 95, 100]), { next: 100, trend: 'up' });
  assert.equal(forecastNext([70, 50, 30])?.trend, 'down');
});

test('a streak counts back from today or yesterday', () => {
  assert.equal(streakDays([on('2026-06-09'), on('2026-06-08')], now), 2);
  assert.equal(streakDays([on('2026-06-10'), on('2026-06-09')], now), 2);
  assert.equal(streakDays([on('2026-06-07')], now), 0);
});

test('weakest subject comes last and is called out', () => {
  const pulse = computePulse({ ...empty, attempts: [
    { at: on('2026-06-01'), percentage: 90, subject: 'Maths' }, { at: on('2026-06-02'), percentage: 40, subject: 'Physics' },
  ] }, now);
  assert.deepEqual(pulse.mastery.map((m) => m.subject), ['Maths', 'Physics']);
  assert.ok(pulse.signals.some((s) => s.text.startsWith('Physics')));
});
