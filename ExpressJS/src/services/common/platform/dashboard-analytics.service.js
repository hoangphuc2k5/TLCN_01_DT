const { effectiveFeeStatusExpression } = require('../../../utils/common/payments/fee-status.util');

function createDashboardAnalyticsService(dependencies) {
  const persistence = dependencies.persistence;
  const { ATTENDANCE_STATUS, FEE_STATUS } = require("../../../config/constants/status.config");
  const { ROLES } = require("../../../config/constants/roles.config");
  const { schoolScope, personalStudentIds, teacherClassScope } = dependencies.services["data-scope"];
  
  const personalRoles = new Set([ROLES.STUDENT, ROLES.PARENT]);
  const teacherRoles = new Set([ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER]);
  const feeStatuses = [FEE_STATUS.UNPAID, FEE_STATUS.PARTIAL, FEE_STATUS.PAID, FEE_STATUS.OVERDUE];
  
  const percent = (part, total) => total ? Math.round((part / total) * 1000) / 10 : 0;
  const clauses = (...items) => ({ $and: items.filter(Boolean) });
  const teacherOwner = actor => actor.role === ROLES.SUBJECT_TEACHER ? { teacherId: actor._id } : null;
  
  const scopedStudentIds = (actor, memo) => {
    if (!memo.has('studentIds')) {
      memo.set('studentIds', personalStudentIds(actor).then(ids => (ids === null ? null : ids)));
    }
    return memo.get('studentIds');
  };

  const getSchoolScope = (actor, memo) => {
    if (!memo.has('schoolScope')) memo.set('schoolScope', schoolScope(actor));
    return memo.get('schoolScope');
  };

  const getTeacherScope = (actor, resource, memo) => {
    const key = `teacherScope:${resource}`;
    if (!memo.has(key)) memo.set(key, teacherClassScope(actor, resource));
    return memo.get(key);
  };
  
  const attendanceFilter = async (actor, memo) => {
    const base = await getSchoolScope(actor, memo);
    if (personalRoles.has(actor.role)) return { document: base, studentIds: await scopedStudentIds(actor, memo) };
    if (teacherRoles.has(actor.role)) {
      return {
        document: clauses(base, await getTeacherScope(actor, 'attendance', memo), teacherOwner(actor)),
        studentIds: null,
      };
    }
    return { document: base, studentIds: null };
  };
  
  const gradeFilter = async (actor, memo) => {
    const base = await getSchoolScope(actor, memo);
    if (personalRoles.has(actor.role)) return clauses(base, { studentId: { $in: await scopedStudentIds(actor, memo) } });
    if (teacherRoles.has(actor.role)) return clauses(base, await getTeacherScope(actor, 'grades', memo), teacherOwner(actor));
    return base;
  };
  
  const feeFilter = async (actor, memo) => {
    const base = await getSchoolScope(actor, memo);
    if (personalRoles.has(actor.role)) return clauses(base, { studentId: { $in: await scopedStudentIds(actor, memo) } });
    return base;
  };
  
  const assignmentFilters = async (actor, memo) => {
    const base = await getSchoolScope(actor, memo);
    if (personalRoles.has(actor.role)) {
      const ids = await scopedStudentIds(actor, memo);
      const students = await persistence.studentsFind({ _id: { $in: ids } });
      return {
        homework: clauses(base, { classId: { $in: students.map(student => student.classId).filter(Boolean) } }, { status: { $in: ['PUBLISHED', 'CLOSED'] } }),
        studentIds: ids,
      };
    }
    if (teacherRoles.has(actor.role)) return { homework: await dependencies.services.homework.assignmentScope(actor), studentIds: null };
    return { homework: base, studentIds: null };
  };
  
  const buildAttendance = async (actor, memo) => {
    const { document, studentIds } = await attendanceFilter(actor, memo);
    const recordMatch = studentIds ? { 'records.studentId': { $in: studentIds } } : {};
    const [facetResult] = await persistence.statusRowsAggregate([
      { $match: clauses(document, recordMatch) },
      { $project: { date: 1, records: 1 } },
      { $unwind: '$records' },
      ...(studentIds ? [{ $match: { 'records.studentId': { $in: studentIds } } }] : []),
      {
        $facet: {
          statuses: [
            { $group: { _id: '$records.status', value: { $sum: 1 } } },
          ],
          trend: [
            {
              $group: {
                _id: { date: { $dateToString: { date: '$date', format: '%Y-%m-%d', timezone: 'Asia/Ho_Chi_Minh' } }, status: '$records.status' },
                value: { $sum: 1 },
              },
            },
            { $sort: { '_id.date': -1 } },
            { $limit: 120 },
          ],
        },
      },
    ]);
    const statusRows = facetResult?.statuses || [];
    const trend = facetResult?.trend || [];
    const counts = Object.fromEntries(statusRows.map(row => [row._id, row.value]));
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    const byDate = new Map();
    for (const row of trend) {
      const value = byDate.get(row._id.date) || { date: row._id.date, total: 0, present: 0, absent: 0, late: 0 };
      value.total += row.value;
      if (row._id.status === ATTENDANCE_STATUS.PRESENT) value.present += row.value;
      else if (row._id.status === ATTENDANCE_STATUS.LATE) value.late += row.value;
      else value.absent += row.value;
      byDate.set(row._id.date, value);
    }
    return {
      total,
      present: counts[ATTENDANCE_STATUS.PRESENT] || 0,
      absentExcused: counts[ATTENDANCE_STATUS.ABSENT_EXCUSED] || 0,
      absentUnexcused: counts[ATTENDANCE_STATUS.ABSENT_UNEXCUSED] || 0,
      late: counts[ATTENDANCE_STATUS.LATE] || 0,
      attendanceRate: total ? percent((counts[ATTENDANCE_STATUS.PRESENT] || 0) + (counts[ATTENDANCE_STATUS.LATE] || 0), total) : null,
      trend: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-30),
    };
  };
  
  const buildFees = async (actor, memo) => {
    const rows = await persistence.rowsAggregate([
      { $match: await feeFilter(actor, memo) },
      { $group: { _id: effectiveFeeStatusExpression(new Date()), count: { $sum: 1 }, amount: { $sum: '$amount' }, paidAmount: { $sum: '$paidAmount' } } },
    ]);
    const byStatus = new Map(rows.map(row => [row._id, row]));
    const statuses = feeStatuses.map(status => {
      const row = byStatus.get(status) || {};
      return { status, count: row.count || 0, amount: row.amount || 0, paidAmount: row.paidAmount || 0 };
    });
    const billed = statuses.reduce((sum, row) => sum + row.amount, 0);
    const paid = statuses.reduce((sum, row) => sum + row.paidAmount, 0);
    return { invoiceCount: statuses.reduce((sum, row) => sum + row.count, 0), billed, paid, outstanding: Math.max(0, billed - paid), collectionRate: percent(paid, billed), statuses };
  };
  
  const buildGrades = async (actor, memo) => {
    const match = await gradeFilter(actor, memo);
    const [agg] = await persistence.rowsAggregateGrades([
      { $match: match },
      {
        $project: {
          computed: {
            $cond: [
              { $isNumber: '$average' },
              '$average',
              {
                $let: {
                  vars: {
                    items: { $ifNull: ['$scores', []] },
                  },
                  in: {
                    $cond: [
                      { $eq: [{ $size: '$$items' }, 0] },
                      null,
                      {
                        $let: {
                          vars: {
                            totals: {
                              $reduce: {
                                input: '$$items',
                                initialValue: { w: 0, s: 0 },
                                in: {
                                  $let: {
                                    vars: {
                                      wt: {
                                        $cond: [
                                          { $gt: [{ $ifNull: ['$$this.weight', 0] }, 0] },
                                          '$$this.weight',
                                          {
                                            $switch: {
                                              branches: [
                                                { case: { $eq: ['$$this.type', 'MIDTERM'] }, then: 2 },
                                                { case: { $eq: ['$$this.type', 'FINAL'] }, then: 3 },
                                              ],
                                              default: 1,
                                            },
                                          },
                                        ],
                                      },
                                    },
                                    in: {
                                      w: { $add: ['$$value.w', '$$wt'] },
                                      s: { $add: ['$$value.s', { $multiply: [{ $ifNull: ['$$this.score', 0] }, '$$wt'] }] },
                                    },
                                  },
                                },
                              },
                            },
                          },
                          in: {
                            $cond: [
                              { $gt: ['$$totals.w', 0] },
                              { $round: [{ $divide: ['$$totals.s', '$$totals.w'] }, 2] },
                              null,
                            ],
                          },
                        },
                      },
                    ],
                  },
                },
              },
            ],
          },
        },
      },
      {
        $group: {
          _id: null,
          sheetCount: { $sum: 1 },
          scoredCount: { $sum: { $cond: [{ $isNumber: '$computed' }, 1, 0] } },
          scoreSum: { $sum: { $cond: [{ $isNumber: '$computed' }, '$computed', 0] } },
          excellent: { $sum: { $cond: [{ $and: [{ $isNumber: '$computed' }, { $gte: ['$computed', 8] }] }, 1, 0] } },
          good: { $sum: { $cond: [{ $and: [{ $isNumber: '$computed' }, { $gte: ['$computed', 6.5] }, { $lt: ['$computed', 8] }] }, 1, 0] } },
          average: { $sum: { $cond: [{ $and: [{ $isNumber: '$computed' }, { $gte: ['$computed', 5] }, { $lt: ['$computed', 6.5] }] }, 1, 0] } },
          needsImprovement: { $sum: { $cond: [{ $and: [{ $isNumber: '$computed' }, { $lt: ['$computed', 5] }] }, 1, 0] } },
        },
      },
    ]);
    const sheetCount = agg?.sheetCount || 0;
    const scoredCount = agg?.scoredCount || 0;
    return {
      sheetCount,
      scoredCount,
      average: scoredCount ? Math.round((agg.scoreSum / scoredCount) * 100) / 100 : null,
      distribution: [
        { key: 'excellent', label: 'Từ 8.0', value: agg?.excellent || 0 },
        { key: 'good', label: '6.5–7.9', value: agg?.good || 0 },
        { key: 'average', label: '5.0–6.4', value: agg?.average || 0 },
        { key: 'needsImprovement', label: 'Dưới 5.0', value: agg?.needsImprovement || 0 },
      ],
    };
  };
  
  const buildAssignments = async (actor, memo) => {
    const { homework, studentIds } = await assignmentFilters(actor, memo);
    const assignments = await persistence.assignmentsFind(homework);
    const ids = assignments.map(assignment => assignment._id);
    if (!ids.length) return { assignments: 0, submitted: 0, graded: 0, pendingUploads: 0 };
    const submissionFilter = { homeworkId: { $in: ids }, ...(studentIds ? { studentId: { $in: studentIds } } : {}) };
    const rows = await persistence.rowsAggregate2([
      { $match: submissionFilter },
      { $group: { _id: '$status', value: { $sum: 1 } } },
    ]);
    const totals = Object.fromEntries(rows.map(row => [row._id, row.value]));
    return {
      assignments: assignments.length,
      submitted: (totals.SUBMITTED || 0) + (totals.GRADED || 0),
      graded: totals.GRADED || 0,
      pendingUploads: totals.UPLOADING || 0,
    };
  };
  
  const buildDashboardAnalytics = async (actor, access = {}) => {
    const memo = new Map();
    const tasks = [];
    if (access.attendance) tasks.push(buildAttendance(actor, memo).then(value => ['attendance', value]));
    if (access.fees) tasks.push(buildFees(actor, memo).then(value => ['fees', value]));
    if (access.grades) tasks.push(buildGrades(actor, memo).then(value => ['grades', value]));
    if (access.assignments) tasks.push(buildAssignments(actor, memo).then(value => ['assignments', value]));
    return Object.fromEntries(await Promise.all(tasks));
  };
  
  return { buildDashboardAnalytics };
  
}

class DashboardAnalyticsService {
  constructor(dependencies) {
    Object.assign(this, createDashboardAnalyticsService(dependencies));
  }
}

module.exports = DashboardAnalyticsService;
