import test from 'node:test';
import assert from 'node:assert/strict';
import { parseText, parseQuestionFile } from '../src/lib/questionImport';

test('extracts questions with inline options and end-of-document Answer Key', () => {
  const doc = `
    Sample Mathematics & Science Test
    1. What is 2 + 3?
    A) 4   B) 5   C) 6   D) 7

    2. Which of the following are prime numbers?
    (A) 2  (B) 4  (C) 5  (D) 9

    3. Value of 6 * 7?

    Answer Key:
    1. B
    2. A, C
    3. 42
  `;
  const res = parseText(doc);
  assert.equal(res.errors.length, 0);
  assert.equal(res.questions.length, 3);
  assert.equal(res.questions[0].type, 'SINGLE_MCQ');
  assert.equal(res.questions[0].options[1].isCorrect, true);
  assert.equal(res.questions[1].type, 'MULTI_MCQ');
  assert.deepEqual(res.questions[1].options.filter((o) => o.isCorrect).map((o) => o.text), ['2', '5']);
  assert.equal(res.questions[2].type, 'NUMERICAL');
  assert.equal(res.questions[2].options[0].text, '42');
});

test('extracts questions when inline Answer: is provided', () => {
  const doc = `
    Q1. Capital of France?
    A) Berlin
    B) Paris
    C) Rome
    D) Madrid
    Answer: B
    Marks: 4
    Explanation: Paris is the capital of France.
  `;
  const res = parseText(doc);
  assert.equal(res.errors.length, 0);
  assert.equal(res.questions.length, 1);
  assert.equal(res.questions[0].marks, 4);
  assert.equal(res.questions[0].explanation, 'Paris is the capital of France.');
  assert.equal(res.questions[0].options[1].isCorrect, true);
});

test('rejects unsupported file types cleanly', async () => {
  await assert.rejects(() => parseQuestionFile('paper.zip', Buffer.from('abc')), /PDF|Word/);
});
