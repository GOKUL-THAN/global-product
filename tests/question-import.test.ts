import assert from 'node:assert/strict';
import test from 'node:test';
import { csvRows, parseAnswerKey, parseRows, parseText, rtfText } from '../src/lib/questionImport';
import { shuffleOptions } from '../src/lib/examIntegrity';

test('reads typed questions with answers, stars and typed values', () => {
  const { questions, errors } = parseText(
    'Unit test\n1. What is 2 + 3?\nA) 4\nB) 5\nAnswer: B\nMarks: 2\n2) Pick primes\n*A. 2\n*B. 3\nC. 4\nQ3. Value of 6 x 7?\nAns: 42'
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(questions.map((q) => q.type), ['SINGLE_MCQ', 'MULTI_MCQ', 'NUMERICAL']);
  assert.equal(questions[0].options[1].isCorrect, true);
  assert.equal(questions[0].marks, 2);
});

test('reports questions without a correct answer', () => {
  const { questions, errors } = parseText('1. Q\nA) x\nB) y\n2. Q\nA) x\nB) y\nAnswer: E');
  assert.equal(questions.length, 0);
  assert.equal(errors.length, 2);
});

test('reads spreadsheet rows with quoted commas', () => {
  const rows = csvRows('Question,A,B,C,D,Answer\r\n"Which, of these?","a, b",c,,,A\r\n');
  const { questions, errors } = parseRows(rows);
  assert.deepEqual(errors, []);
  assert.equal(questions[0].options[0].text, 'a, b');
});

test('keeps the order of options that refer to each other', () => {
  const options = [{ id: '1', text: 'x' }, { id: '2', text: 'y' }, { id: '3', text: 'All of the above' }];
  assert.deepEqual(shuffleOptions(options, 'seed'), options);
});

test('reads an answer key and RTF text', () => {
  const key = parseAnswerKey('B, a c, x');
  assert.equal(key, null);
  assert.deepEqual(parseAnswerKey('B, AC, 12')!.map((a) => a.type), ['SINGLE_MCQ', 'MULTI_MCQ', 'NUMERICAL']);
  const { questions } = parseText(rtfText('{\\rtf1{\\fonttbl{\\f0 Arial;}}\\f0 1. Two?\\par A) 2\\par B) 3\\par Answer: A\\par}'));
  assert.equal(questions[0].text, 'Two?');
});
