import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGridRow, scoreNumber, isDirty, manualScores, previewAverage, pasteGradeCells, lockedGradeCell, otherScores } from '../../src/features/grades/grade-grid.js';
const student = { _id: 'one', name: 'QA Student' };

test('zero, decimal commas and blank cells remain distinct and invalid scores are rejected', () => {
  assert.equal(scoreNumber('0'), 0);
  assert.equal(scoreNumber('8,5'), 8.5);
  assert.equal(scoreNumber(''), null);
  for (const input of ['-1', '11', '1e1', 'abc', '8,5,2']) assert.ok(Number.isNaN(scoreNumber(input)));
});
test('editing a grid row retains extra existing columns and homework provenance in previews', () => {
  const grade = { scores: [
    { _id: 'a', type: 'ORAL', score: 6, weight: 1, note: 'Keep note' },
    { type: 'QUIZ_15', score: 8, weight: 1 }, { type: 'QUIZ_15', score: 9, weight: 1 },
    { type: 'QUIZ_15', score: 10, weight: 1, sourceSubmissionId: 'linked' },
  ] };
  const row = createGridRow(student, grade);
  assert.equal(isDirty(row), false);
  row.values.oral1 = '0'; row.values.oral2 = '8,5'; row.values.oral3 = '10';
  assert.equal(isDirty(row), true);
  const scores = manualScores(row);
  assert.equal(scores.filter(item => item.type === 'ORAL').length, 3);
  assert.equal(scores[0].note, 'Keep note');
  assert.equal(scores.find(item => item.sourceSubmissionId), undefined);
  assert.equal(scores.find(item => item.score === 9).type, 'QUIZ_15');
  assert.equal(previewAverage(row), 7.58);
  assert.equal(grade.scores[0].score, 6);
});
test('blanking an existing manual cell removes it while leaving synced scores unchanged', () => {
  const row = createGridRow(student, { scores: [{ type: 'ORAL', score: 8, weight: 1 }, { type: 'QUIZ_15', score: 0, weight: 1, sourceSubmissionId: 'linked' }] });
  row.values.oral1 = '';
  assert.deepEqual(manualScores(row), []);
  assert.equal(previewAverage(row), 0);
});
test('oral column positions survive saving with gaps and coexist with older unnumbered scores', () => {
  const row = createGridRow(student, { scores: [{ type: 'ORAL', score: 9, weight: 1, oralSlot: 2 }] });
  assert.equal(row.values.oral1, ''); assert.equal(row.values.oral2, '9');
  const reloaded = createGridRow(student, { scores: manualScores(row) });
  assert.equal(reloaded.values.oral1, ''); assert.equal(reloaded.values.oral2, '9');
  const mixed = createGridRow(student, { scores: [{ type: 'ORAL', score: 7, weight: 1 }, { type: 'ORAL', score: 9, weight: 1, oralSlot: 2 }] });
  assert.equal(mixed.values.oral1, '7'); assert.equal(mixed.values.oral2, '9');
});
test('targeted homework and exam results occupy locked columns and are counted once in previews', () => {
  const row = createGridRow(student, { scores: [
    { type: 'ORAL', oralSlot: 2, score: 8, weight: 1, targeted: true, sourceSubmissionId: 'hw' },
    { type: 'FINAL', score: 9, weight: 3, targeted: true, sourceExamId: 'exam', sourceAttemptId: 'attempt' },
    { type: 'QUIZ_15', score: 7, weight: 1, sourceSubmissionId: 'legacy' },
  ] });
  assert.equal(row.values.oral2, '8'); assert.equal(row.values.final, '9');
  assert.equal(lockedGradeCell(row, 'oral2'), true); assert.equal(lockedGradeCell(row, 'final'), true);
  assert.deepEqual(manualScores(row), []);
  assert.equal(otherScores(row).length, 1);
  assert.equal(previewAverage(row), 8.4);
  assert.throws(() => pasteGradeCells([row], 0, 1, '7\t8'), /đã đồng bộ/);
  assert.equal(row.values.oral2, '8');
});
test('Excel rectangular paste preserves blank positions and rejects invalid or oversized regions atomically', () => {
  const rows = [createGridRow(student), createGridRow({ _id: 'two' })];
  const pasted = pasteGradeCells(rows, 0, 0, '0\t8,5\t\r\n7\t9\t10\r\n');
  assert.equal(pasted[0].values.oral1, '0'); assert.equal(pasted[0].values.oral2, '8,5'); assert.equal(pasted[0].values.oral3, '');
  assert.equal(pasted[1].values.oral3, '10');
  assert.equal(rows[0].values.oral1, '');
  assert.throws(() => pasteGradeCells(rows, 1, 0, '8\n9'), /vượt quá/);
  assert.throws(() => pasteGradeCells(rows, 0, 5, '8\t9'), /vượt quá/);
  assert.throws(() => pasteGradeCells(rows, 0, 0, '8\t11'), /không hợp lệ/);
  assert.equal(rows[0].values.oral1, '');
});
