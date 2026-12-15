import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveSlot, timetableConflicts } from '../../src/features/timetable/timetable-grid.js';

const first = { dayOfWeek: 1, period: 1, subjectId: 'math', teacherId: 'a', room: 'A' };
const second = { dayOfWeek: 2, period: 3, subjectId: 'art', teacherId: 'b', room: 'B' };

test('move and swap preserve lesson identity, leave history snapshots intact and respect locks', () => {
  const original = [first, second];
  assert.deepEqual(moveSlot(original, first, second), [
    { ...first, dayOfWeek: 2, period: 3 }, { ...second, dayOfWeek: 1, period: 1 },
  ]);
  assert.equal(original[0].period, 1);
  const locked = [first, { ...second, locked: true }];
  assert.equal(moveSlot(locked, first, second), locked);
  assert.equal(moveSlot(locked, second, first), locked);
  assert.equal(moveSlot(original, second, { dayOfWeek: 5, period: 5 })[1].period, 5);
});

test('detects teacher and normalized room conflicts in another class', () => {
  const peers = [
    { ...first, teacherId: { _id: 'a' }, room: '' },
    { ...second, teacherId: 'c', room: ' b ' },
  ];
  assert.deepEqual([...timetableConflicts([first, second], peers)], [
    ['1:1', 'Trùng lịch giáo viên'], ['2:3', 'Trùng phòng học'],
  ]);
});
