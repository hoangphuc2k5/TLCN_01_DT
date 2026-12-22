// Reproduction evidence for the pre-remediation snapshot. OBSERVED tests confirm a leak;
// they are deliberately excluded from npm test and are not security acceptance tests.
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const jwt = require('jsonwebtoken');
Object.assign(process.env, { JWT_SECRET: 'isolated-profile-file-scope-review', FILE_STORAGE_DRIVER: 'local' });
const f = require('../../src/tests/common/fixtures/business-fixture')();
const app = require('../../src/app');
let server, origin, storageRoot;
before(async () => {
  storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'permission-regression-'));
  process.env.FILE_LOCAL_ROOT = storageRoot;
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}/v1/api`;
});
beforeEach(async () => {
  await f.models['teacher-assignment'].create({ schoolId: f.school._id, academicYearId: f.year._id, teacherId: f.otherTeacher._id, classId: f.cls._id, subjectId: f.subject._id });
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (storageRoot && path.dirname(path.resolve(storageRoot)) === path.resolve(os.tmpdir()) && path.basename(storageRoot).startsWith('permission-regression-')) await fs.rm(storageRoot, { recursive: true, force: true });
});
const headers = actor => ({ Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}` });
const raw = (actor, method, url, body) => fetch(origin + url, { method, headers: { ...headers(actor), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
const call = async (actor, method, url, body) => { const r = await raw(actor, method, url, body); return { status: r.status, ...(await r.json()) }; };
const refs = () => ({ classId: String(f.cls._id), subjectId: String(f.subject._id), academicYearId: String(f.year._id) });
const privateProfile = actor => call(actor, 'PUT', '/auth/profile', { address: `DEMO_PRIVATE_HOME_${actor.role}`, phone: 'DEMO_PRIVATE_PHONE', dateOfBirth: '1990-02-03' });
const assertPrivate = (profile, actor) => {
  assert.equal(profile.address, `DEMO_PRIVATE_HOME_${actor.role}`);
  assert.equal(profile.phone, 'DEMO_PRIVATE_PHONE');
  assert.equal(profile.dateOfBirth, '1990-02-03T00:00:00.000Z');
  assert.equal(profile.password, undefined); assert.equal(profile.security, undefined);
};
const multipart = async (actor, url, fields) => {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, String(value));
  body.set('file', new Blob(['SYNTHETIC FILE SCOPE'], { type: 'text/plain' }), 'scope-demo.txt');
  const r = await fetch(origin + url, { method: 'POST', headers: headers(actor), body });
  return { status: r.status, ...(await r.json()) };
};

test('OBSERVED F1/A: SYSTEM announcements disclose the author personal profile across school boundaries', async () => {
  assert.equal((await privateProfile(f.superAdmin)).status, 200);
  const notice = await call(f.superAdmin, 'POST', '/announcements', { scope: 'SYSTEM', title: 'Shared synthetic announcement', content: 'Public announcement body' }); assert.equal(notice.status, 201, notice.EM);
  for (const actor of [f.otherTeacher, f.student, f.foreignStudent]) {
    assert.equal((await call(actor, 'GET', '/users')).status, 403);
    const directory = await call(actor, 'GET', `/users/directory?q=${encodeURIComponent(f.superAdmin.email)}`); assert.equal(directory.status, 200);
    assert.ok(!directory.data.some(row => row._id === String(f.superAdmin._id)));
    const list = await call(actor, 'GET', '/announcements'); assert.equal(list.status, 200);
    const row = list.data.find(row => row._id === notice.data._id); assert.ok(row);
    assertPrivate(row.createdBy, f.superAdmin);
  }
});

test('OBSERVED F1/B: attendance, grades and timetables return full teacher profile fields to students, parents and peer teachers', async () => {
  assert.equal((await privateProfile(f.teacher)).status, 200);
  await f.models.timetable.create({ schoolId: f.school._id, classId: f.cls._id, academicYearId: f.year._id, status: 'APPROVED', slots: [{ dayOfWeek: 1, period: 1, subjectId: f.subject._id, teacherId: f.teacher._id }] });
  const attendance = await call(f.teacher, 'POST', '/attendance', { ...refs(), date: '2026-12-21', period: 1, records: [{ studentId: String(f.student._id), status: 'PRESENT' }] }); assert.equal(attendance.status, 200, attendance.EM);
  const grade = await call(f.teacher, 'POST', '/grades', { ...refs(), studentId: String(f.student._id), semester: 1, scores: [{ type: 'ORAL', score: 8 }] }); assert.ok([200, 201].includes(grade.status), grade.EM);
  for (const actor of [f.student, f.parent, f.otherTeacher]) {
    const directory = await call(actor, 'GET', `/users/directory?q=${encodeURIComponent(f.teacher.email)}`); assert.equal(directory.status, 200);
    const publicTeacher = directory.data.find(row => row._id === String(f.teacher._id)); assert.ok(publicTeacher); assert.equal(publicTeacher.address, undefined);
    const sessions = await call(actor, 'GET', '/attendance'); assert.equal(sessions.status, 200); assertPrivate(sessions.data[0].teacherId, f.teacher);
    const grades = await call(actor, 'GET', '/grades'); assert.equal(grades.status, 200); assertPrivate(grades.data[0].teacherId, f.teacher);
    const tables = await call(actor, 'GET', '/timetables'); assert.equal(tables.status, 200); assertPrivate(tables.data[0].slots[0].teacherId, f.teacher);
  }
});

test('OBSERVED F1/C: a personal leave list includes the reviewer private profile', async () => {
  assert.equal((await privateProfile(f.academic)).status, 200);
  const leave = await call(f.student, 'POST', '/leave-requests', { type: 'STUDENT_ABSENCE', reason: 'Synthetic leave', fromDate: '2026-12-25', toDate: '2026-12-25' }); assert.equal(leave.status, 201, leave.EM);
  const review = await call(f.academic, 'PATCH', `/leave-requests/${leave.data._id}/review`, { status: 'APPROVED' }); assert.equal(review.status, 200, review.EM);
  const list = await call(f.student, 'GET', '/leave-requests'); assert.equal(list.status, 200);
  assertPrivate(list.data.find(row => row._id === leave.data._id).reviewedBy, f.academic);
});

test('OBSERVED F1/D: payment history includes an otherwise inaccessible global administrator private profile', async () => {
  assert.equal((await privateProfile(f.superAdmin)).status, 200);
  const invoice = await call(f.superAdmin, 'POST', '/fees', { schoolId: String(f.school._id), studentId: String(f.student._id), academicYearId: String(f.year._id), title: 'Synthetic invoice', amount: 100, dueDate: '2027-01-01' }); assert.equal(invoice.status, 201, invoice.EM);
  const paid = await call(f.superAdmin, 'POST', '/payments', { invoiceId: invoice.data._id, amount: 50, method: 'CASH' }); assert.equal(paid.status, 200, paid.EM);
  const users = await call(f.admin, 'GET', '/users?role=SUPER_ADMIN'); assert.equal(users.status, 200); assert.deepEqual(users.data, []);
  const list = await call(f.admin, 'GET', '/payments'); assert.equal(list.status, 200);
  const row = list.data.find(row => row.invoiceId._id === invoice.data._id); assert.ok(row);
  assertPrivate(row.recordedBy, f.superAdmin);
});

test('DENIED: private material file metadata, bytes, download history and deletion remain owned and school scoped', async () => {
  const created = await multipart(f.teacher, '/materials/upload', { ...refs(), title: 'Synthetic private file', isShared: false }); assert.equal(created.status, 201, created.EM);
  const assetId = String(created.data.fileAssetId?._id || created.data.fileAssetId), id = created.data._id;
  assert.equal((await call(f.teacher, 'GET', `/files/${assetId}`)).status, 200);
  const own = await raw(f.teacher, 'GET', `/files/${assetId}/download`); assert.equal(own.status, 200); assert.equal(await own.text(), 'SYNTHETIC FILE SCOPE');
  for (const actor of [f.otherTeacher, f.student, f.foreignStudent]) {
    assert.equal((await call(actor, 'GET', `/files/${assetId}`)).status, 404);
    assert.equal((await call(actor, 'GET', `/files/${assetId}/download`)).status, 404);
    const list = await call(actor, 'GET', '/materials'); assert.equal(list.status, 200); assert.ok(!list.data.some(row => row._id === id));
  }
  assert.equal((await call(f.otherTeacher, 'GET', `/materials/${id}/downloads`)).status, 404);
  assert.equal((await call(f.otherTeacher, 'DELETE', `/materials/${id}`)).status, 403);
});

test('DENIED: student attachment downloads cannot use a material route or another teacher, and stop after assignment removal', async () => {
  const homework = await call(f.otherTeacher, 'POST', '/homeworks', { ...refs(), title: 'File ownership', availableFrom: '2026-09-01', dueAt: '2027-05-31' }); assert.equal(homework.status, 201, homework.EM);
  assert.equal((await call(f.otherTeacher, 'PATCH', `/homeworks/${homework.data._id}/publish`, {})).status, 200);
  assert.equal((await call(f.student, 'POST', `/homeworks/${homework.data._id}/submissions`, { submissionMode: 'FILE' })).status, 201);
  const uploaded = await multipart(f.student, `/homeworks/${homework.data._id}/submission-attachments`, {}); assert.equal(uploaded.status, 201, uploaded.EM);
  const id = uploaded.data._id;
  const own = await raw(f.otherTeacher, 'GET', `/homework-submission-files/${id}/download`); assert.equal(own.status, 200); assert.equal(await own.text(), 'SYNTHETIC FILE SCOPE');
  assert.equal((await call(f.teacher, 'GET', `/homework-submission-files/${id}/download`)).status, 404);
  assert.equal((await call(f.otherTeacher, 'GET', `/files/${id}/download`)).status, 404);
  await f.models['teacher-assignment'].deleteMany({ teacherId: f.otherTeacher._id });
  assert.equal((await call(f.otherTeacher, 'GET', `/homework-submission-files/${id}/download`)).status, 404);
});

test('DENIED: the old teacher cannot alter or re-sync a gradebook after the selected semester transfers classes', async () => {
  const target = await f.models.class.create({ schoolId: f.school._id, academicYearId: f.year._id, name: 'Transfer target', gradeLevel: 10 });
  await f.models['teacher-assignment'].create({ schoolId: f.school._id, academicYearId: f.year._id, classId: target._id, subjectId: f.subject._id, teacherId: f.otherTeacher._id });
  const homework = await call(f.teacher, 'POST', '/homeworks', { ...refs(), title: 'Transfer grade boundary', availableFrom: '2026-09-01', dueAt: '2027-05-31', gradeTarget: { semester: 1, type: 'ORAL', oralSlot: 1 } }); assert.equal(homework.status, 201, homework.EM);
  assert.equal((await call(f.teacher, 'PATCH', `/homeworks/${homework.data._id}/publish`, {})).status, 200);
  const submitted = await call(f.student, 'POST', `/homeworks/${homework.data._id}/submissions`, { answerText: 'Synthetic answer' }); assert.equal(submitted.status, 201);
  assert.equal((await call(f.teacher, 'PATCH', `/assignment-submissions/${submitted.data._id}/grade`, { score: 9 })).status, 200);
  const initial = await f.models.grade.findOne({ studentId: f.student._id }); assert.ok(initial);
  assert.equal((await call(f.admin, 'PUT', `/users/${f.student._id}`, { classId: String(target._id), transferReason: 'Synthetic transfer', transferSemester: 1 })).status, 200);
  const moved = await f.models.grade.findById(initial._id); assert.equal(String(moved.classId), String(target._id));
  const scoresBefore = JSON.stringify(moved.scores);
  assert.equal((await call(f.teacher, 'POST', `/assignment-submissions/${submitted.data._id}/sync-grade`, {})).status, 409);
  assert.equal((await call(f.teacher, 'POST', `/grades/${initial._id}/scores`, { type: 'ORAL', oralSlot: 2, score: 10 })).status, 403);
  assert.equal(JSON.stringify((await f.models.grade.findById(initial._id)).scores), scoresBefore);
  const receiver = await call(f.otherTeacher, 'POST', `/grades/${initial._id}/scores`, { type: 'ORAL', oralSlot: 2, score: 8 }); assert.equal(receiver.status, 200, receiver.EM);
});

test('DENIED: removing material read permission blocks file routes even for the owner', async () => {
  const created = await multipart(f.otherTeacher, '/materials/upload', { ...refs(), title: 'Revoked material permission', isShared: false }); assert.equal(created.status, 201, created.EM);
  const id = String(created.data.fileAssetId?._id || created.data.fileAssetId);
  const role = await f.models.role.findOne({ code: 'SUBJECT_TEACHER' }), original = role.permissions.toObject();
  try {
    await f.models.role.updateOne({ _id: role._id }, { permissions: original.filter(row => row.resource !== 'materials') });
    await f.services['role-permission-cache'].reload();
    for (const url of ['/materials', `/files/${id}`, `/files/${id}/download`]) assert.equal((await call(f.otherTeacher, 'GET', url)).status, 403);
  } finally {
    await f.models.role.updateOne({ _id: role._id }, { permissions: original }); await f.services['role-permission-cache'].reload();
  }
});
