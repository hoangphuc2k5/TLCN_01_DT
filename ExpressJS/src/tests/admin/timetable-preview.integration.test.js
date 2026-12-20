const { test } = require('node:test');
const assert = require('node:assert/strict');
const f = require('../common/fixtures/business-fixture')();

test('timetable preview reports cross-class teacher/room conflicts without persisting a new timetable', async () => {
  const otherClass = await f.models.class.create({ name: '10C', schoolId: f.school._id, academicYearId: f.year._id, gradeLevel: 10 });
  const slot = { dayOfWeek: 1, period: 1, teacherId: f.teacher._id, subjectId: f.subject._id, room: 'Room A' };
  await f.models.timetable.create({ schoolId: f.school._id, academicYearId: f.year._id, classId: otherClass._id, status: 'APPROVED', slots: [slot] });
  const base = { classId: f.cls._id, academicYearId: f.year._id };
  const result = await f.services.timetable.previewTimetable(f.admin, { ...base, slots: [slot] });
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].dayOfWeek, 1);
  assert.ok(result.conflicts[0].reason);
  assert.deepEqual(await f.services.timetable.previewTimetable(f.admin, { ...base, slots: [{ ...slot, period: 2 }] }), { conflicts: [] });
  assert.equal(await f.models.timetable.countDocuments(), 1);
  for (const plan of [{}, { days: [1], periods: 3, lessons: [{ teacherId: f.teacher._id, subjectId: f.subject._id, count: 0 }] }]) {
    await assert.rejects(() => f.services.timetable.previewTimetable(f.admin, { ...base, plan }), error => error.statusCode === 400);
  }
});
