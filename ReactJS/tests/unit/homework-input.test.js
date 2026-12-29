import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeworkSubmissionError, parseHomeworkScore } from '../../src/features/assignments/homework-input.js';

test('scores preserve out-of-range input and accept decimal comma and zero', () => {
  assert.equal(parseHomeworkScore('11'), 11);
  assert.equal(parseHomeworkScore('-1'), -1);
  assert.equal(parseHomeworkScore('0'), 0);
  assert.equal(parseHomeworkScore('8,5'), 8.5);
  for (const invalid of ['', ' ', '0xA', 'NaN', '11/10']) assert.ok(Number.isNaN(parseHomeworkScore(invalid)));
});

test('student availability matches inclusive submission and late deadlines', () => {
  const item = { status: 'PUBLISHED', availableFrom: '2026-12-20T00:00:00Z', dueAt: '2026-12-27T00:00:00Z', lateUntil: '2026-12-28T00:00:00Z' };
  const open = Date.parse(item.availableFrom), due = Date.parse(item.dueAt), late = Date.parse(item.lateUntil);
  assert.match(homeworkSubmissionError(item, open - 1), /chưa đến/);
  assert.equal(homeworkSubmissionError(item, open), '');
  assert.equal(homeworkSubmissionError(item, due), '');
  assert.match(homeworkSubmissionError(item, due + 1), /quá hạn/);
  assert.equal(homeworkSubmissionError({ ...item, allowLate: true }, late), '');
  assert.match(homeworkSubmissionError({ ...item, allowLate: true }, late + 1), /quá hạn/);
  assert.match(homeworkSubmissionError({ ...item, submission: { status: 'GRADED' } }, open), /đã được chấm/);
  assert.match(homeworkSubmissionError({ ...item, status: 'CLOSED' }, open), /đã đóng/);
});
