const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'isolated-assignment-boundary-test';
const f = require('../common/fixtures/business-fixture')();
const app = require('../../app');
let server, origin, lit, classB, classC, pupilB, pupilC;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}/v1/api`;
});
beforeEach(async () => {
  lit = await f.models.subject.create({ schoolId: f.school._id, name: 'Literature', code: 'LIT' });
  classB = await f.models.class.create({ schoolId: f.school._id, academicYearId: f.year._id, name: '10B', gradeLevel: 10 });
  classC = await f.models.class.create({ schoolId: f.school._id, academicYearId: f.year._id, name: '10C', gradeLevel: 10 });
  pupilB = await f.user('pupil-b', 'STUDENT', { classId: classB._id });
  pupilC = await f.user('pupil-c', 'STUDENT', { classId: classC._id });
  await f.models['teacher-assignment'].create([
    { schoolId: f.school._id, academicYearId: f.year._id, teacherId: f.otherTeacher._id, classId: f.cls._id, subjectId: f.subject._id },
    ...[f.teacher, f.otherTeacher].map(actor => ({ schoolId: f.school._id, academicYearId: f.year._id, teacherId: actor._id, classId: classB._id, subjectId: lit._id })),
  ]);
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });
const call = async (actor, method, path, body) => {
  const response = await fetch(origin + path, { method, headers: {
    Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json',
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, ...(await response.json()) };
};
const refs = () => ({ classId: String(f.cls._id), subjectId: String(f.subject._id), academicYearId: String(f.year._id) });
const homework = overrides => ({ ...refs(), title: 'Boundary homework', availableFrom: '2026-09-01', dueAt: '2027-05-31', ...overrides });
const plan = () => ({ ...refs(), title: 'Boundary lesson', objectives: 'Objectives', content: 'Content', durationMinutes: 45, activities: [{ title: 'Activity', durationMinutes: 15 }] });
const revoke = actor => f.models['teacher-assignment'].deleteOne({ teacherId: actor._id, classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id });

for (const role of ['SUBJECT_TEACHER', 'HOMEROOM_TEACHER']) {
  test(`${role}: revoked homework assignment blocks listing, detail, submissions and every mutation without changing persisted data`, async () => {
    const actor = role === 'SUBJECT_TEACHER' ? f.otherTeacher : f.teacher;
    const draft = await call(actor, 'POST', '/homeworks', homework());
    const active = await call(actor, 'POST', '/homeworks', homework({ title: 'Active homework' }));
    assert.equal(draft.status, 201, draft.EM); assert.equal(active.status, 201, active.EM);
    assert.equal((await call(actor, 'PATCH', `/homeworks/${active.data._id}/publish`, {})).status, 200);
    const submitted = await call(f.student, 'POST', `/homeworks/${active.data._id}/submissions`, { answerText: 'Answer' });
    assert.equal(submitted.status, 201, submitted.EM);
    const attachment = await f.models['file-asset'].create({ schoolId: f.school._id, uploadedBy: f.student._id, purpose: 'HOMEWORK_SUBMISSION', originalName: 'answer.txt', mimeType: 'text/plain', sizeBytes: 6, sha256: 'fixture', driver: 'local', key: `boundary-${submitted.data._id}`, status: 'READY' });
    await f.models['homework-submission'].updateOne({ _id: submitted.data._id }, { attachmentIds: [attachment._id] });
    assert.equal(String((await f.services.file.accessibleHomeworkAttachment(actor, attachment._id))._id), String(attachment._id));
    assert.equal((await call(actor, 'GET', `/homeworks/${active.data._id}/submissions`)).data.length, 1);
    await revoke(actor); // Another class/subject assignment remains: it must not grant access here.
    const operations = [
      ['GET', `/homeworks/${active.data._id}`],
      ['GET', `/homeworks/${active.data._id}/submissions`],
      ['GET', `/homework-submission-files/${attachment._id}/download`],
      ['PUT', `/homeworks/${draft.data._id}`, { title: 'Forbidden' }],
      ['PATCH', `/homeworks/${draft.data._id}/publish`, {}],
      ['PATCH', `/homeworks/${active.data._id}/close`, {}],
      ['PATCH', `/assignment-submissions/${submitted.data._id}/grade`, { score: 8, feedback: 'Forbidden' }],
    ];
    for (const [method, path, body] of operations) assert.equal((await call(actor, method, path, body)).status, 404, path);
    assert.equal((await call(actor, 'GET', '/homeworks')).data.length, 0);
    assert.equal((await f.models.homework.findById(draft.data._id)).status, 'DRAFT');
    assert.equal((await f.models.homework.findById(active.data._id)).status, 'PUBLISHED');
    const stored = await f.models['homework-submission'].findById(submitted.data._id);
    assert.equal(stored.status, 'SUBMITTED'); assert.equal(stored.score, null); assert.equal(stored.gradedAt, null);
    assert.equal(await f.models.grade.countDocuments(), 0);
    // Personal reads and staff reads stay available; staff writes still require RBAC.
    for (const viewer of [f.student, f.parent, f.academic]) assert.equal((await call(viewer, 'GET', `/homeworks/${active.data._id}/submissions`)).status, 200);
    assert.equal((await call(f.academic, 'PATCH', `/assignment-submissions/${submitted.data._id}/grade`, { score: 7 })).status, 403);
    assert.equal((await call(f.superAdmin, 'PATCH', `/assignment-submissions/${submitted.data._id}/grade`, { score: 7 })).status, 200);
    assert.equal((await call(f.superAdmin, 'PATCH', `/homeworks/${active.data._id}/close`, {})).status, 200);
  });

  test(`${role}: sending a draft or rejected lesson rechecks the exact current assignment and preserves its revision on denial`, async () => {
    const actor = role === 'SUBJECT_TEACHER' ? f.otherTeacher : f.teacher;
    const draft = await call(actor, 'POST', '/lesson-plans', plan()); assert.equal(draft.status, 201, draft.EM);
    assert.equal((await call(actor, 'PATCH', `/lesson-plans/${draft.data._id}/submit`, {})).status, 200);
    assert.equal((await call(f.academic, 'PATCH', `/lesson-plans/${draft.data._id}/review`, { status: 'REJECTED', reviewNote: 'Revise' })).status, 200);
    const another = await call(actor, 'POST', '/lesson-plans', plan()); assert.equal(another.status, 201);
    await revoke(actor);
    for (const [id, status, revision] of [[draft.data._id, 'REJECTED', 1], [another.data._id, 'DRAFT', 0]]) {
      assert.equal((await call(actor, 'PATCH', `/lesson-plans/${id}/submit`, {})).status, 403);
      const stored = await f.models['lesson-plan'].findById(id);
      assert.equal(stored.status, status); assert.equal(stored.revision, revision);
    }
    await f.models['teacher-assignment'].create({ schoolId: f.school._id, academicYearId: f.year._id, teacherId: actor._id, classId: f.cls._id, subjectId: f.subject._id });
    assert.equal((await call(actor, 'PATCH', `/lesson-plans/${draft.data._id}/submit`, {})).status, 200);
  });
}

test('homework ownership is still required when two teachers share the exact assignment; assigned lifecycle remains usable', async () => {
  const created = await call(f.teacher, 'POST', '/homeworks', homework()); assert.equal(created.status, 201);
  assert.equal((await call(f.otherTeacher, 'PATCH', `/homeworks/${created.data._id}/publish`, {})).status, 404);
  assert.equal((await call(f.teacher, 'PATCH', `/homeworks/${created.data._id}/publish`, {})).status, 200);
  const submitted = await call(f.student, 'POST', `/homeworks/${created.data._id}/submissions`, { answerText: 'Answer' }); assert.equal(submitted.status, 201);
  const grade = await call(f.teacher, 'PATCH', `/assignment-submissions/${submitted.data._id}/grade`, { score: 8 });
  assert.equal(grade.status, 200, grade.EM); assert.equal(grade.data.score, 8);
  assert.equal((await call(f.teacher, 'PATCH', `/homeworks/${created.data._id}/close`, {})).status, 200);
});

test('retake lists preserve exact class/subject/year pairs for both teacher roles and never trust a supplied class snapshot', async () => {
  const make = async (student, subject, extra = {}) => {
    const result = await call(student, 'POST', '/retake-requests', { subjectId: String(subject._id), reason: 'Request', ...extra });
    assert.equal(result.status, 201, result.EM); return result.data;
  };
  const own = await make(f.student, f.subject, { classId: String(classC._id) }); assert.equal(own.classId, String(f.cls._id));
  const ownB = await make(pupilB, lit, { requestType: 'REPEAT_COURSE' });
  await make(f.student, lit); await make(pupilB, f.subject); await make(pupilC, lit);
  const oldYear = await f.models['academic-year'].create({ schoolId: f.school._id, name: '2025-2026', startDate: '2025-08-01', endDate: '2026-07-01' });
  await f.models['retake-request'].create({ schoolId: f.school._id, studentId: f.student._id, classId: f.cls._id, subjectId: f.subject._id, academicYearId: oldYear._id, reason: 'Other year' });
  for (const actor of [f.teacher, f.otherTeacher]) {
    const list = await call(actor, 'GET', '/retake-requests'); assert.equal(list.status, 200);
    assert.deepEqual(list.data.map(row => row._id).sort(), [own._id, ownB._id].sort());
    assert.equal((await call(actor, 'PATCH', `/retake-requests/${own._id}/review`, { status: 'APPROVED' })).status, 403);
    await revoke(actor);
    assert.deepEqual((await call(actor, 'GET', '/retake-requests')).data.map(row => row._id), [ownB._id]);
    await f.models['teacher-assignment'].deleteMany({ teacherId: actor._id });
    assert.deepEqual((await call(actor, 'GET', '/retake-requests')).data, []);
  }
  const parent = await call(f.parent, 'GET', '/retake-requests'); assert.equal(parent.data.length, 3);
  assert.ok(parent.data.every(row => row.studentId._id === String(f.student._id)));
  const student = await call(f.student, 'GET', '/retake-requests'); assert.deepEqual(student.data.map(row => row._id), parent.data.map(row => row._id));
  assert.equal((await call(f.academic, 'GET', '/retake-requests')).data.length, 6);
});

test('new retake requests keep the original class after a student transfers', async () => {
  const created = await call(f.student, 'POST', '/retake-requests', { subjectId: String(f.subject._id), reason: 'Before transfer' }); assert.equal(created.status, 201);
  await f.models.user.updateOne({ _id: f.student._id }, { classId: classC._id });
  assert.deepEqual((await call(f.teacher, 'GET', '/retake-requests')).data.map(row => row._id), [created.data._id]);
  await revoke(f.teacher);
  await f.models['teacher-assignment'].create({ schoolId: f.school._id, teacherId: f.teacher._id, classId: classC._id, subjectId: f.subject._id, academicYearId: f.year._id });
  assert.deepEqual((await call(f.teacher, 'GET', '/retake-requests')).data, []);
});

test('legacy requests resolve the class at creation through transfer history and hide unprovable or foreign records', async () => {
  const createLegacy = (studentId, subjectId, createdAt, schoolId = f.school._id) => f.models['retake-request'].create({ schoolId, studentId, subjectId, academicYearId: f.year._id, reason: 'Legacy', createdAt });
  const before = await createLegacy(f.student._id, f.subject._id, new Date('2026-09-01'));
  const after = await createLegacy(f.student._id, f.subject._id, new Date('2026-11-01'));
  const stable = await createLegacy(pupilB._id, lit._id, new Date('2026-09-01'));
  await createLegacy(f.foreignStudent._id, f.subject._id, new Date('2026-09-01'), f.foreignSchool._id);
  await f.models.user.updateOne({ _id: f.student._id }, { classId: classC._id, classHistory: [{ fromClassId: f.cls._id, toClassId: classC._id, academicYearId: f.year._id, effectiveAt: new Date('2026-10-01') }] });
  for (const actor of [f.teacher, f.otherTeacher]) {
    assert.deepEqual((await call(actor, 'GET', '/retake-requests')).data.map(row => row._id).sort(), [String(before._id), String(stable._id)].sort());
  }
  assert.ok(!(await call(f.teacher, 'GET', '/retake-requests')).data.some(row => row._id === String(after._id)));
  await f.models.user.updateOne({ _id: f.student._id }, { 'classHistory.0.toClassId': classB._id });
  assert.deepEqual((await call(f.teacher, 'GET', '/retake-requests')).data.map(row => row._id), [String(stable._id)]);
});
