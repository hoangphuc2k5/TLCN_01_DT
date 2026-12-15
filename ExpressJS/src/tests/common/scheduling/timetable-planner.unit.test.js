const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkPlan, generateTimetable, timeKey } = require('../../../utils/common/scheduling/timetable-planner.util');

const math = { subjectId: 'math', teacherId: 'teacher-a', count: 2, room: 'A' };
const art = { subjectId: 'art', teacherId: 'teacher-b', count: 2, room: 'B' };

test('allocates exact lesson counts across days without moving a fixed lesson', () => {
  const plan = { days: [1, 2, 3, 4], periods: 2, lessons: [math, art] };
  const fixed = { subjectId: math.subjectId, teacherId: math.teacherId, room: 'A', dayOfWeek: 1, period: 2, locked: true };
  const result = generateTimetable(plan, [fixed], slot => {
    if (slot.teacherId === math.teacherId && slot.dayOfWeek === 2) return 'Trùng lịch giáo viên';
    if (slot.room === 'B' && slot.period === 2) return 'Trùng phòng học';
    return null;
  }, () => 0.5);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.slots.find(slot => slot.locked), fixed);
  assert.equal(checkPlan(plan, result.slots, true), null);
  assert.equal(new Set(result.slots.map(timeKey)).size, 4);
  assert.equal(new Set(result.slots.map(slot => slot.dayOfWeek)).size, 4);
  assert.ok(result.slots.every(slot => slot.room !== 'B' || slot.period === 1));
});

test('keeps the maximum feasible number of lessons and describes competing class slots', () => {
  const plan = { days: [1], periods: 3, lessons: [math, art] };
  const result = generateTimetable(plan, [], () => null, () => 0.5);
  assert.equal(result.slots.length, 3);
  assert.equal(result.missing.length, 1);
  assert.match(result.missing[0].reasons[0], /cạnh tranh/);
  assert.equal(checkPlan(plan, result.slots, false), null);
  assert.match(checkPlan(plan, result.slots, true), /Chưa đủ/);
  const invalid = [{ ...result.slots[0], room: 'khác' }, ...result.slots.slice(1)];
  assert.match(checkPlan(plan, invalid, false), /khác phòng/);
});
