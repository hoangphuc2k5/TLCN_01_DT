const { test } = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');
const f = require('../common/fixtures/business-fixture')();
const rejected = (fn, status) => assert.rejects(fn, error => error.statusCode === status);
const payload = (overrides = {}) => ({ classId: f.cls._id, subjectId: f.subject._id, date: '2026-09-07', period: 2,
  records: [{ studentId: f.student._id, status: 'PRESENT' }], ...overrides });
const timetable = (overrides = {}) => f.models.timetable.create({ schoolId: f.school._id, classId: f.cls._id,
  academicYearId: f.year._id, status: 'APPROVED', slots: [{ teacherId: f.teacher._id, subjectId: f.subject._id, dayOfWeek: 1, period: 2 }], ...overrides });
const write = (data = payload(), actor = f.teacher) => f.services.attendance.recordAttendance(actor, data);

test('teacher saves and replaces only their approved dated lesson, preserving the Vietnam calendar day', async () => {
  await timetable();
  const first = await write(payload({ date: '2026-09-06T17:00:00.000Z' }));
  const second = await write(payload({ records: [{ studentId: f.student._id, status: 'LATE' }] }));
  assert.equal(String(first._id), String(second._id));
  assert.equal(second.date.toISOString(), '2026-09-07T00:00:00.000Z');
  assert.equal(second.records[0].status, 'LATE');
  assert.equal(await f.models.attendance.countDocuments(), 1);
  assert.equal((await f.services.attendance.listAttendance(f.parent, { date: '2026-09-07' })).length, 1);
});

test('teacher and homeroom cannot bypass class, subject, date, period or assignment restrictions', async () => {
  await timetable();
  for (const changed of [{ date: '2026-09-08' }, { period: 1 }, { classId: f.foreignClass._id }, { subjectId: null }]) {
    await rejected(() => write(payload(changed)), changed.subjectId === null ? 400 : 403);
  }
  for (const period of [0, 11, 1.5, '2']) await rejected(() => write(payload({ period })), 400);
  await rejected(() => write(payload({ date: '2026-02-30' })), 400);
  await rejected(() => write(payload(), f.otherTeacher), 403);
  await f.models['teacher-assignment'].deleteMany({});
  await rejected(() => write(), 403);
  assert.equal(await f.models.attendance.countDocuments(), 0);
});

test('an assigned second subject does not permit attendance during another subject lesson', async () => {
  await timetable();
  const literature = await f.models.subject.create({ schoolId: f.school._id, name: 'Literature', code: 'LIT' });
  await f.models['teacher-assignment'].create({ schoolId: f.school._id, academicYearId: f.year._id, teacherId: f.teacher._id, classId: f.cls._id, subjectId: literature._id });
  await rejected(() => write(payload({ subjectId: literature._id })), 403);
});

test('draft, ineffective and outside-academic-year lessons cannot be recorded', async () => {
  const table = await timetable({ status: 'DRAFT' });
  await rejected(() => write(), 403);
  table.status = 'APPROVED'; table.effectiveFrom = new Date('2026-09-14'); await table.save();
  await rejected(() => write(), 403);
  table.effectiveFrom = null; table.effectiveTo = new Date('2026-09-01'); await table.save();
  await rejected(() => write(), 403);
  table.effectiveTo = null; await table.save();
  await rejected(() => write(payload({ date: '2027-07-05' })), 403);
});

test('approved teacher absence cancels regular attendance; only approved makeup lessons are accepted', async () => {
  const table = await timetable();
  const leave = await f.models['leave-request'].create({ schoolId: f.school._id, requesterId: f.teacher._id,
    type: 'TEACHER_ABSENCE', reason: 'Demo leave', fromDate: '2026-09-07', toDate: '2026-09-07', status: 'PENDING' });
  await write();
  leave.status = 'APPROVED'; await leave.save();
  await rejected(() => write(), 403);
  const makeup = await f.models['leave-request'].create({ schoolId: f.school._id, requesterId: f.teacher._id,
    type: 'MAKEUP_CLASS', reason: 'Demo makeup', fromDate: '2026-09-08', toDate: '2026-09-08', status: 'PENDING',
    makeup: { absenceId: leave._id, timetableId: table._id, teacherId: f.teacher._id, classId: f.cls._id,
      subjectId: f.subject._id, academicYearId: f.year._id, originalDate: '2026-09-07', originalPeriod: 2,
      date: '2026-09-08', period: 4, room: 'Demo' } });
  await rejected(() => write(payload({ date: '2026-09-08', period: 4 })), 403);
  makeup.status = 'APPROVED'; await makeup.save();
  assert.equal((await write(payload({ date: '2026-09-08', period: 4 }))).period, 4);
  makeup.status = 'CANCELLED'; await makeup.save();
  await rejected(() => write(payload({ date: '2026-09-08', period: 4 })), 403);
});

test('Excel imports infer the subject from the exact approved lesson and reject off-schedule groups', async () => {
  await timetable();
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
    { className: f.cls.name, studentCode: f.student.code, date: '2026-09-07', period: 2, status: 'PRESENT' },
    { className: f.cls.name, studentCode: f.student.code, date: '2026-09-08', period: 2, status: 'LATE' },
  ]), 'Attendance');
  const result = await f.services.import.importAttendance(f.teacher, XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  assert.equal(result.success, 1); assert.equal(result.failed, 1);
  assert.equal(result.errors[0].line, 3);
  const doc = await f.models.attendance.findOne();
  assert.equal(String(doc.subjectId), String(f.subject._id));
  assert.equal(await f.models.attendance.countDocuments(), 1);
});

test('a scheduled teacher cannot overwrite an attendance record belonging to another teacher', async () => {
  await timetable();
  await f.models.attendance.create({ ...payload(), schoolId: f.school._id, teacherId: f.otherTeacher._id });
  await rejected(() => write(), 409);
  assert.equal(String((await f.models.attendance.findOne()).teacherId), String(f.otherTeacher._id));
});

test('course-scoped administrative attendance cannot overwrite another subject in the same period', async () => {
  const otherSubject = await f.models.subject.create({ schoolId: f.school._id, name: 'Other subject', code: 'OTHER-SUBJECT' });
  await write(payload({ subjectId: otherSubject._id }), f.admin);
  await rejected(() => f.services.attendance.recordAttendance(f.admin, payload(), { strictSubject: true }), 409);
  assert.equal(String((await f.models.attendance.findOne()).subjectId), String(otherSubject._id));
});

test('school managers retain administrative recording, while student roster boundaries still apply', async () => {
  assert.ok(await write(payload({ date: '2026-09-08' }), f.admin));
  await timetable();
  await rejected(() => write(payload({ records: [{ studentId: f.foreignStudent._id, status: 'PRESENT' }] })), 403);
});
