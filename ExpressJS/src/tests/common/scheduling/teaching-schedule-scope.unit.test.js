const { test } = require('node:test');
const assert = require('node:assert/strict');
const TeachingScheduleService = require('../../../services/common/scheduling/teaching-schedule.service');

test('dated schedule unwraps the scoped filter before querying Mongo and keeps the teacher scope', async () => {
  const calls = {};
  const service = new TeachingScheduleService({
    persistence: {
      tablesFind: async filter => { calls.tables = filter; return []; },
      makeupsFind: async filter => { calls.makeups = filter; return []; },
      absencesFind: async filter => { calls.absences = filter; return []; },
    },
    services: {
      'data-scope': { objectId: value => value },
      'timetable-scope': async () => ({
        filter: { $and: [{ schoolId: 'school-1' }, { classId: 'class-1' }] },
        teacherId: 'teacher-1', ownTeacher: true, forStudents: false,
      }),
      'schedule-dates': {
        daysBetween: () => ['2026-12-24'],
        dateKey: () => '2026-12-24',
        weekday: () => 4,
        DAY: 86400000,
        room: value => value || '',
      },
    },
  });

  const rows = await service.schedule({ _id: 'teacher-1', role: 'SUBJECT_TEACHER' }, {
    fromDate: '2026-12-24', toDate: '2026-12-24',
  });

  assert.deepEqual(rows, []);
  assert.deepEqual(calls.tables, {
    $and: [
      { $and: [{ schoolId: 'school-1' }, { classId: 'class-1' }] },
      { status: 'APPROVED' },
      { 'slots.teacherId': 'teacher-1' },
    ],
  });
  assert.deepEqual(calls.makeups, {
    $and: [{ schoolId: 'school-1' }, { 'makeup.classId': 'class-1' }, { 'makeup.teacherId': 'teacher-1' },
      { $or: [
        { 'makeup.date': { $gte: '2026-12-24', $lte: '2026-12-24' } },
        { 'makeup.originalDate': { $gte: '2026-12-24', $lte: '2026-12-24' } },
      ] }],
    status: 'APPROVED', type: 'MAKEUP_CLASS',
  });
  assert.deepEqual(calls.absences, {
    schoolId: { $in: [] }, status: 'APPROVED', type: 'TEACHER_ABSENCE',
    requesterId: 'teacher-1',
    fromDate: { $lt: new Date('2026-12-25T00:00:00.000Z') }, toDate: { $gte: new Date('2026-12-24T00:00:00.000Z') },
  });
});
