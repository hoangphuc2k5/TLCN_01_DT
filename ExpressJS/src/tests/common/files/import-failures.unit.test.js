const { test } = require('node:test');
const assert = require('node:assert/strict');
const ImportContext = require('../../../services/common/files/import/context');
const Grades = require('../../../services/common/files/import/grades.handlers');
const Attendance = require('../../../services/common/files/import/attendance.handlers');
const Fees = require('../../../services/common/files/import/fees.handlers');
const Users = require('../../../services/common/files/import/users.handlers');
const Exams = require('../../../services/common/files/import/exams.handlers');
const actor = { _id: 'actor', schoolId: 'school' };

test('an Excel workbook beyond the row limit is rejected before import', () => {
  const XLSX = require('xlsx');
  const context = new ImportContext({ persistence: {}, services: {} });
  const workbook = XLSX.utils.book_new();
  const rows = Array.from({ length: Number(process.env.IMPORT_MAX_ROWS || 5000) + 1 }, () => ['ST1']);
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['studentCode'], ...rows]), 'Students');
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  assert.throws(() => context.parseWorkbook(buffer), { statusCode: 413 });
});

test('an uncached student lookup trims the code and restricts the lookup to students in the school', async () => {
  const context = new ImportContext({
    persistence: {
      findStudentByCodeFindOne: async filter => {
        assert.deepEqual(filter, { schoolId: 'school', code: 'ST1', role: 'STUDENT' });
        return { _id: 'student' };
      },
    },
    services: {},
  });
  assert.deepEqual(await context.findStudentByCode('school', ' ST1 '), { _id: 'student' });
});

function setup(rows, options = {}) {
  const writes = [];
  const context = new ImportContext({ persistence: {
    findClassByNameFindOne: async () => ({ _id: 'class' }), findStudentByCodeFindOne: async () => ({ _id: 'student' }),
    byNameFindOne: async () => ({ _id: 'year' }), currentFindOne: async () => null, findYearByNameFindOne: async () => null,
    subjectFindOne: async () => ({ _id: 'subject' }), subjectFindOne2: async () => null,
    ...options.persistence,
  }, services: {
    user: { createUser: async (...args) => writes.push(args) },
    grade: { upsertGrade: options.write || (async (...args) => writes.push(args)) },
    attendance: { recordAttendance: options.write || (async (...args) => writes.push(args)) },
    fee: { createInvoice: options.write || (async (...args) => writes.push(args)) },
    exam: { createExam: async (user, data) => { writes.push(data); return { _id: 'exam', ...data }; } },
  } });
  context.parseWorkbook = () => rows;
  return { context, writes };
}

test('grade imports reject invalid rows and report a failed grouped write with its original line number', async () => {
  const valid = { studentCode: 'ST1', className: '10A', subjectCode: 'MATH', academicYear: '2026', score: 8 };
  const scenarios = [
    { row: { ...valid, studentCode: '' }, expected: /Thiếu/ },
    { row: { ...valid, type: 'INVALID' }, expected: /Loại điểm/ },
    { persistence: { findStudentByCodeFindOne: async () => null }, expected: /HS/ },
    { persistence: { findClassByNameFindOne: async () => null }, expected: /lớp/ },
    { persistence: { subjectFindOne: async () => null }, expected: /môn/ },
    { persistence: { byNameFindOne: async () => null }, expected: /năm học/ },
  ];
  for (const scenario of scenarios) {
    const { context, writes } = setup([scenario.row || valid], scenario);
    const result = await new Grades({ context }).importGrades(actor);
    assert.equal(result.failed, 1);
    assert.equal(result.success, 0);
    assert.equal(result.errors[0].line, 2);
    assert.match(result.errors[0].message, scenario.expected);
    assert.equal(writes.length, 0);
  }
  const { context } = setup([valid, { ...valid, type: 'MIDTERM' }], { write: async () => { throw new Error('Grouped write rejected'); } });
  assert.deepEqual(await new Grades({ context }).importGrades(actor), { success: 0, failed: 2, errors: [{ line: 2, message: 'Grouped write rejected' }] });
});

test('attendance imports distinguish missing columns, invalid statuses and group write failures', async () => {
  const valid = { date: '2026-12-20', className: '10A', studentCode: 'ST1', status: 'PRESENT' };
  for (const row of [{ ...valid, date: '' }, { ...valid, status: 'INVALID' }]) {
    const { context, writes } = setup([row]);
    const result = await new Attendance({ context }).importAttendance(actor);
    assert.equal(result.failed, 1);
    assert.equal(result.errors[0].line, 2);
    assert.equal(writes.length, 0);
  }
  const { context } = setup([valid, { ...valid, studentCode: 'ST2' }], { write: async () => { throw 'Grouped attendance error'; } });
  assert.deepEqual(await new Attendance({ context }).importAttendance(actor), { success: 0, failed: 2, errors: [{ line: 2, message: 'Grouped attendance error' }] });
});

test('fee and user import errors retain row-level diagnostics without writing invalid records', async () => {
  const valid = { studentCode: 'ST1', academicYear: '2026', title: 'Tuition', amount: 100, dueDate: '2027-01-01' };
  for (const scenario of [
    { persistence: { byNameFindOne: async () => null } },
    { row: { ...valid, title: '' } },
    { write: async () => { throw new Error('Invoice failed'); } },
  ]) {
    const { context, writes } = setup([scenario.row || valid], scenario);
    const result = await new Fees({ context }).importFees(actor);
    assert.equal(result.failed, 1);
    assert.equal(result.success, 0);
    assert.equal(result.errors[0].line, 2);
    assert.equal(writes.length, 0);
  }
  const { context, writes } = setup([{ name: 'Forbidden', email: 'user@gmail.com', role: 'SUPER_ADMIN', password: 'LongPassword@Test123' }]);
  assert.equal((await new Users({ context }).importUsers(actor)).failed, 1);
  assert.equal(writes.length, 0);
});

test('exam imports ignore blank rows and return diagnostics for missing prompts and invalid choices', async () => {
  const valid = { prompt: 'Question', type: 'MCQ', optionA: 'One', optionB: 'Two', correctKey: 'B' };
  for (const row of [{ note: 'Missing prompt' }, { ...valid, optionB: '' }, { ...valid, correctKey: 'C' }]) {
    const { context } = setup([row]);
    assert.throws(() => new Exams({ context }).parseExamQuestions(), error => error.statusCode === 400);
  }
  const blank = setup([{}]);
  assert.deepEqual(new Exams({ context: blank.context }).parseExamQuestions(), { total: 0, questions: [], errors: [] });
  await assert.rejects(() => new Exams({ context: blank.context }).importExam(actor), error => error.statusCode === 400);
  const { context } = setup([valid, { note: 'Missing prompt' }]);
  const parsed = new Exams({ context }).parseExamQuestions();
  assert.equal(parsed.total, 1);
  assert.equal(parsed.errors.length, 1);
  assert.equal(parsed.errors[0].line, 3);
});

test('import context resolves case-insensitive headers and current/latest-year fallbacks', async () => {
  const { context } = setup([], { persistence: { byNameFindOne: async () => null, currentFindOne: async () => ({ _id: 'current' }) } });
  assert.equal(context.pick({ STUDENTCODE: 'ST1' }, 'studentCode'), 'ST1');
  assert.equal((await context.findYearByName('school', 'unknown'))._id, 'current');
  const latest = setup([], { persistence: { byNameFindOne: async () => null, findYearByNameFindOne: async () => ({ _id: 'latest' }) } });
  assert.equal((await latest.context.findYearByName('school', ''))._id, 'latest');
});
