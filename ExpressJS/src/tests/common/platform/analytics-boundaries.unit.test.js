const { test } = require('node:test');
const assert = require('node:assert/strict');
const Analytics = require('../../../services/common/platform/dashboard-analytics.service');

test('school analytics count late/absent records and calculate weighted legacy grades in the school scope', async () => {
  const filters = [];
  const scope = { schoolId: 'own-school' };
  const service = new Analytics({ persistence: {
    statusRowsAggregate: async pipeline => {
      filters.push(pipeline[0].$match);
      return [{
        statuses: ['PRESENT', 'LATE', 'ABSENT_EXCUSED'].map(_id => ({ _id, value: 1 })),
        trend: [
          { _id: { date: '2026-12-19', status: 'PRESENT' }, value: 1 },
          { _id: { date: '2026-12-19', status: 'LATE' }, value: 1 },
          { _id: { date: '2026-12-20', status: 'ABSENT_EXCUSED' }, value: 1 },
        ],
      }];
    },
    rowsAggregateGrades: async pipeline => {
      filters.push(pipeline[0].$match);
      const branches = pipeline[1].$project.computed.$cond[2].$let.in.$cond[2].$let.vars.totals.$reduce.in.$let.vars.wt.$cond[2].$switch.branches;
      assert.ok(branches.some(b => b.case.$eq[1] === 'MIDTERM' && b.then === 2));
      assert.ok(branches.some(b => b.case.$eq[1] === 'FINAL' && b.then === 3));
      return [{ sheetCount: 1, scoredCount: 1, scoreSum: 6.5, excellent: 0, good: 1, average: 0, needsImprovement: 0 }];
    },
    assignmentsFind: async filter => { filters.push(filter); return []; },
  }, services: { 'data-scope': { schoolScope: async () => ({ ...scope }), personalStudentIds: async () => null } } });
  const result = await service.buildDashboardAnalytics({ role: 'SCHOOL_ADMIN' }, { attendance: true, grades: true, assignments: true });
  assert.equal(result.attendance.total, 3);
  assert.equal(result.attendance.attendanceRate, 66.7);
  assert.deepEqual(result.attendance.trend, [
    { date: '2026-12-19', total: 2, present: 1, late: 1, absent: 0 },
    { date: '2026-12-20', total: 1, present: 0, late: 0, absent: 1 },
  ]);
  assert.equal(result.grades.average, 6.5);
  assert.equal(result.grades.distribution.find(row => row.key === 'good').value, 1);
  assert.deepEqual(result.assignments, { assignments: 0, submitted: 0, graded: 0, pendingUploads: 0 });
  assert.deepEqual(filters, [{ $and: [scope, {}] }, scope, scope]);
});
