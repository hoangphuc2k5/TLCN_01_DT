const { test } = require('node:test');
const assert = require('node:assert/strict');
const DashboardFactory = require('../../../services/common/platform/dashboard-factory.service');

const cases = [
  ['SUPER_ADMIN', ['schools', 'users', 'clusters', 'systemAnnouncements']],
  ['CLUSTER_ADMIN', ['schools', 'users', 'unpaid']],
  ['SCHOOL_ADMIN', ['students', 'teachers', 'classes', 'pendingLeave', 'unpaid']],
  ['ACADEMIC_AFFAIRS', ['students', 'teachers', 'classes', 'pendingLeave', 'unpaid']],
  ['SUBJECT_TEACHER', ['attendanceSessions', 'gradeSheets']],
  ['HOMEROOM_TEACHER', ['attendanceSessions', 'gradeSheets']],
  ['ACCOUNTANT', []],
  ['STUDENT', ['subjects', 'attendanceSessions', 'invoices']],
  ['PARENT', ['children', 'grades', 'invoices', 'leaveRequests']],
  ['LIBRARIAN', ['books', 'loans', 'facilities']],
  ['CUSTOM_ROLE', []],
];
for (const [role, expectedKeys] of cases) test(`dashboard factory builds ${role} statistics with its tenant and personal scope`, async () => {
  const calls = [];
  const actor = { _id: 'actor', role, schoolId: 'school', clusterId: 'cluster' };
  const school = { _id: 'school', name: 'School', code: 'SCH', status: 'ACTIVE', privateSetting: 'must not leak' };
  const grades = [{ _id: 'grade' }];
  const invoices = [{ _id: 'invoice-1' }, { _id: 'invoice-2' }];
  const persistence = {
    count: async (model, filter = {}) => { calls.push({ model, filter }); return 7; },
    findSchools: async filter => { assert.deepEqual(filter, { _id: { $in: ['school'] } }); return [school]; },
    findGrades: async filter => {
      assert.equal(filter.schoolId, 'school');
      assert.deepEqual(filter.studentId, { $in: ['child'] });
      if (role === 'STUDENT') assert.ok(filter.$or);
      return grades;
    },
    findGradedSubjectIds: async filter => {
      assert.equal(filter.schoolId, 'school');
      assert.deepEqual(filter.studentId, { $in: ['child'] });
      assert.deepEqual(filter.$or, [{ average: { $type: 'number' } }, { 'scores.score': { $type: 'number' } }]);
      return ['math', 'literature'];
    },
    findInvoices: async filter => { assert.deepEqual(filter, { schoolId: 'school', studentId: { $in: ['child'] } }); return invoices; },
  };
  const scope = {
    schoolScope: async user => { assert.equal(user, actor); return { schoolId: role === 'CLUSTER_ADMIN' ? { $in: ['school'] } : 'school' }; },
    personalStudentIds: async () => ['child'],
    teacherClassScope: async (user, resource) => { assert.equal(user, actor); assert.ok(['attendance', 'grades'].includes(resource)); return { classId: { $in: ['assigned-class'] } }; },
  };
  const result = await new DashboardFactory({ repositories: { dashboard: persistence }, services: { 'data-scope': scope } }).create(role).build(actor);
  assert.deepEqual(result.stats.map(stat => stat.key), expectedKeys);
  assert.ok(result.stats.every(stat => typeof stat.value === 'number'));
  if (role === 'CLUSTER_ADMIN') {
    assert.equal(result.stats[0].value, 1);
    assert.equal(result.schools[0].privateSetting, undefined);
    assert.ok(calls.every(call => call.filter.schoolId.$in[0] === 'school'));
  } else if (['SCHOOL_ADMIN', 'ACADEMIC_AFFAIRS', 'ACCOUNTANT', 'LIBRARIAN'].includes(role)) {
    assert.ok(calls.every(call => call.filter.schoolId === 'school'));
  } else if (role.endsWith('TEACHER')) {
    const ownerScope = role === 'SUBJECT_TEACHER' ? [{ teacherId: 'actor' }] : [];
    assert.deepEqual(calls.map(call => call.filter.$and), [
      [{ schoolId: 'school' }, { classId: { $in: ['assigned-class'] } }, ...ownerScope],
      [{ schoolId: 'school' }, { classId: { $in: ['assigned-class'] } }, ...ownerScope],
    ]);
  } else if (['STUDENT', 'PARENT'].includes(role)) {
    assert.equal(result.grades, grades);
    assert.equal(result.invoices, invoices);
    assert.ok(calls.every(call => call.filter.schoolId === 'school'));
    if (role === 'STUDENT') assert.equal(result.stats[0].value, 2);
  } else if (role === 'CUSTOM_ROLE') assert.deepEqual(result, { title: 'Dashboard', stats: [], widgets: [] });
});
