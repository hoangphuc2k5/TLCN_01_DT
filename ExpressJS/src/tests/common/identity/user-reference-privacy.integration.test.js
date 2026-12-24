const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'isolated-user-reference-privacy';
const f = require('../fixtures/business-fixture')();
const app = require('../../../app');
let server, origin;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}/v1/api`;
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });
const call = async (actor, method, url, body) => {
  const response = await fetch(origin + url, { method, headers: {
    Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}`,
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, ...(await response.json()) };
};
const refs = () => ({ classId: String(f.cls._id), subjectId: String(f.subject._id), academicYearId: String(f.year._id) });
const privateProfile = async actor => {
  const result = await call(actor, 'PUT', '/auth/profile', { address: 'SYNTHETIC_PRIVATE_HOME', phone: 'SYNTHETIC_PRIVATE_PHONE', dateOfBirth: '1990-02-03', bio: 'SYNTHETIC_PRIVATE_BIO' });
  assert.equal(result.status, 200, result.EM);
  // Non-profile identity and historical fields must also stay out of display references.
  await f.models.user.updateOne({ _id: actor._id }, { googleId: `synthetic-${actor._id}`, ssoSubject: `synthetic-${actor._id}`, classHistory: [{ fromClassId: f.cls._id, toClassId: f.cls._id, reason: 'SYNTHETIC_PRIVATE_HISTORY' }] });
};
const assertDisplay = (reference, actor) => {
  assert.ok(reference && typeof reference === 'object', 'display reference must still be populated');
  assert.deepEqual(Object.keys(reference).sort(), ['_id', 'code', 'name']);
  assert.equal(reference._id, String(actor._id));
  assert.equal(reference.name, actor.name);
  assert.equal(reference.code, actor.code);
};
const createInvoice = async (student = f.student, school = f.school, year = f.year) => {
  const result = await call(f.superAdmin, 'POST', '/fees', { schoolId: String(school._id), studentId: String(student._id), academicYearId: String(year._id), title: 'Synthetic privacy invoice', amount: 100, dueDate: '2026-09-01' });
  assert.equal(result.status, 201, result.EM);
  return result.data;
};

test('SYSTEM announcement authors expose only display fields even across schools', async () => {
  await privateProfile(f.superAdmin);
  const notice = await call(f.superAdmin, 'POST', '/announcements', { scope: 'SYSTEM', title: 'Synthetic notice', content: 'Public body' });
  assert.equal(notice.status, 201, notice.EM);
  for (const actor of [f.superAdmin, f.admin, f.academic, f.teacher, f.otherTeacher, f.student, f.parent, f.foreignStudent]) {
    const list = await call(actor, 'GET', '/announcements'); assert.equal(list.status, 200, list.EM);
    const row = list.data.find(row => row._id === notice.data._id); assert.ok(row);
    assert.equal(row.content, 'Public body'); assertDisplay(row.createdBy, f.superAdmin);
  }
  assert.equal((await call(f.foreignStudent, 'GET', '/users')).status, 403);
});

test('attendance, grades and timetables retain names and IDs without teacher or student profiles', async () => {
  for (const actor of [f.teacher, f.otherTeacher, f.student, f.peer]) await privateProfile(actor);
  await f.models['teacher-assignment'].create({ schoolId: f.school._id, academicYearId: f.year._id, teacherId: f.otherTeacher._id, classId: f.cls._id, subjectId: f.subject._id });
  await f.models.timetable.create({ schoolId: f.school._id, classId: f.cls._id, academicYearId: f.year._id, status: 'APPROVED', slots:
    [f.teacher, f.otherTeacher].map((teacher, index) => ({ dayOfWeek: 1, period: index + 1, subjectId: f.subject._id, teacherId: teacher._id })),
  });
  const attendance = await call(f.teacher, 'POST', '/attendance', { ...refs(), date: '2026-12-21', period: 1, records: [f.student, f.peer].map(student => ({ studentId: String(student._id), status: 'PRESENT' })) });
  assert.equal(attendance.status, 200, attendance.EM);
  const grade = await call(f.teacher, 'POST', '/grades', { ...refs(), studentId: String(f.student._id), semester: 1, scores: [{ type: 'ORAL', score: 8 }] });
  assert.ok([200, 201].includes(grade.status), grade.EM);
  for (const actor of [f.student, f.parent, f.otherTeacher, f.admin, f.academic]) {
    const sessions = await call(actor, 'GET', '/attendance'); assert.equal(sessions.status, 200, sessions.EM);
    assert.equal(sessions.data.length, 1); assertDisplay(sessions.data[0].teacherId, f.teacher);
    const students = ['STUDENT', 'PARENT'].includes(actor.role) ? [f.student] : [f.student, f.peer];
    assert.equal(sessions.data[0].records.length, students.length);
    for (const record of sessions.data[0].records) assertDisplay(record.studentId, students.find(student => String(student._id) === record.studentId._id));
    const grades = await call(actor, 'GET', '/grades'); assert.equal(grades.status, 200, grades.EM);
    assert.equal(grades.data.length, 1); assertDisplay(grades.data[0].studentId, f.student); assertDisplay(grades.data[0].teacherId, f.teacher);
    assert.equal(grades.data[0].average, 8); assert.equal(grades.data[0].subjectId.name, f.subject.name);
    const tables = await call(actor, 'GET', '/timetables'); assert.equal(tables.status, 200, tables.EM);
    assert.equal(tables.data.length, 1);
    const visibleTeachers = actor === f.otherTeacher ? [f.otherTeacher] : [f.teacher, f.otherTeacher];
    assert.equal(tables.data[0].slots.length, visibleTeachers.length);
    tables.data[0].slots.forEach((slot, index) => assertDisplay(slot.teacherId, visibleTeachers[index]));
    assert.equal(tables.data[0].classId.name, f.cls.name);
  }
  for (const url of ['/attendance', '/grades', '/timetables']) {
    const foreign = await call(f.foreignStudent, 'GET', url); assert.equal(foreign.status, 200, foreign.EM); assert.deepEqual(foreign.data, []);
  }
});

test('leave requests return display references for requester, student and reviewer', async () => {
  for (const actor of [f.student, f.parent, f.academic]) await privateProfile(actor);
  for (const actor of [f.student, f.parent]) {
    const leave = await call(actor, 'POST', '/leave-requests', { type: 'STUDENT_ABSENCE', studentId: String(f.student._id), reason: 'Synthetic leave', fromDate: '2026-12-25', toDate: '2026-12-25' });
    assert.equal(leave.status, 201, leave.EM);
    assert.equal((await call(f.academic, 'PATCH', `/leave-requests/${leave.data._id}/review`, { status: 'APPROVED' })).status, 200);
    for (const reader of [actor, f.teacher, f.admin]) {
      const list = await call(reader, 'GET', '/leave-requests'); assert.equal(list.status, 200, list.EM);
      const row = list.data.find(row => row._id === leave.data._id); assert.ok(row);
      assertDisplay(row.requesterId, actor); assertDisplay(row.studentId, f.student); assertDisplay(row.reviewedBy, f.academic);
      assert.equal(row.status, 'APPROVED');
    }
  }
});

test('payment history does not disclose global recorder or student private profiles', async () => {
  await privateProfile(f.superAdmin); await privateProfile(f.student);
  const invoice = await createInvoice();
  const paid = await call(f.superAdmin, 'POST', '/payments', { invoiceId: invoice._id, amount: 50, method: 'CASH' }); assert.equal(paid.status, 200, paid.EM);
  const users = await call(f.admin, 'GET', '/users?role=SUPER_ADMIN'); assert.equal(users.status, 200); assert.deepEqual(users.data, []);
  for (const actor of [f.admin, f.superAdmin]) {
    const list = await call(actor, 'GET', '/payments'); assert.equal(list.status, 200, list.EM);
    const row = list.data.find(row => row.invoiceId._id === invoice._id); assert.ok(row);
    assertDisplay(row.recordedBy, f.superAdmin); assertDisplay(row.studentId, f.student); assert.equal(row.amount, 50);
    assert.deepEqual(Object.keys(row.invoiceId).sort(), ['_id', 'amount', 'dueDate', 'paidAmount', 'status', 'title']);
  }
  assert.equal((await call(f.student, 'GET', '/payments')).status, 403);
});

test('invoice and debtor lists use minimal student references and retain school and child scope', async () => {
  await privateProfile(f.student); await privateProfile(f.foreignStudent);
  const invoice = await createInvoice(); await createInvoice(f.foreignStudent, f.foreignSchool, f.foreignYear);
  const accountant = await f.user('privacy-accountant', 'ACCOUNTANT');
  for (const actor of [f.student, f.parent, f.admin, accountant]) {
    const list = await call(actor, 'GET', '/fees'); assert.equal(list.status, 200, list.EM);
    assert.equal(list.data.length, 1); assert.equal(list.data[0]._id, invoice._id); assertDisplay(list.data[0].studentId, f.student);
    assert.equal(list.data[0].academicYearId.name, f.year.name); assert.equal(list.data[0].amount, 100);
    const foreign = await call(actor, 'GET', `/fees?schoolId=${f.foreignSchool._id}`); assert.equal(foreign.status, 200); assert.deepEqual(foreign.data, []);
  }
  for (const actor of [f.admin, accountant]) {
    const list = await call(actor, 'GET', '/fees/debtors'); assert.equal(list.status, 200, list.EM);
    assert.equal(list.data.length, 1); assertDisplay(list.data[0].studentId, f.student); assert.equal(list.data[0].outstanding, 100);
  }
  assert.equal((await call(f.parent, 'GET', '/fees/debtors')).status, 403);
});

test('authorized self profile, user management and student transcript still retain required personal information', async () => {
  await privateProfile(f.student);
  const profile = await call(f.student, 'GET', '/auth/me'); assert.equal(profile.status, 200, profile.EM);
  assert.equal(profile.data.address, 'SYNTHETIC_PRIVATE_HOME'); assert.equal(profile.data.phone, 'SYNTHETIC_PRIVATE_PHONE');
  assert.equal(profile.data.dateOfBirth, '1990-02-03T00:00:00.000Z');
  const users = await call(f.admin, 'GET', '/users?role=STUDENT'); assert.equal(users.status, 200, users.EM);
  const managed = users.data.find(row => row._id === String(f.student._id)); assert.ok(managed); assert.equal(managed.address, profile.data.address);
  const transcript = await f.services.certificate.getTranscript(f.parent, f.student._id);
  assert.equal(new Date(transcript.student.dateOfBirth).toISOString(), profile.data.dateOfBirth);
  assert.equal(transcript.student.name, f.student.name);
});

test('deleted referenced users remain null without hiding the announcement or grade', async () => {
  const notice = await call(f.superAdmin, 'POST', '/announcements', { scope: 'SYSTEM', title: 'Former author', content: 'Public body' }); assert.equal(notice.status, 201);
  await f.models.user.deleteOne({ _id: f.superAdmin._id });
  const list = await call(f.student, 'GET', '/announcements'); assert.equal(list.status, 200, list.EM);
  assert.equal(list.data.find(row => row._id === notice.data._id).createdBy, null);
  const grade = await call(f.teacher, 'POST', '/grades', { ...refs(), studentId: String(f.student._id), semester: 1, scores: [{ type: 'ORAL', score: 8 }] }); assert.ok([200, 201].includes(grade.status));
  await f.models.user.deleteOne({ _id: f.student._id });
  const grades = await call(f.admin, 'GET', '/grades'); assert.equal(grades.status, 200, grades.EM);
  assert.equal(grades.data.length, 1); assert.equal(grades.data[0].studentId, null); assertDisplay(grades.data[0].teacherId, f.teacher);
});
