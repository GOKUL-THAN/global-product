import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignedTo, defaultConfig, isAssigned, publishProblem } from '../src/lib/examRules';

test('competitive exams need 25 to 300 questions, class tests do not', () => {
  assert.ok(publishProblem('', 0));
  assert.equal(publishProblem('', 5), null);
  assert.equal(publishProblem('SCHOOL', 5), null);
  assert.ok(publishProblem('NEET', 24));
  assert.equal(publishProblem('NEET', 25), null);
  assert.equal(publishProblem('JEE', 300), null);
  assert.ok(publishProblem('TUITION', 301));
});

test('an exam is assigned by student, batch or class', () => {
  const student = { userId: 'u1', classId: 'c1', batchIds: ['b1'] };
  const none = defaultConfig('t');
  assert.equal(isAssigned(none), false);
  assert.equal(assignedTo(none, student), false);
  assert.equal(assignedTo({ ...none, studentIds: ['u1'] }, student), true);
  assert.equal(assignedTo({ ...none, batchIds: ['b1'] }, student), true);
  assert.equal(assignedTo({ ...none, classIds: ['c1'] }, student), true);
  assert.equal(assignedTo({ ...none, classIds: ['c2'] }, student), false);
});
