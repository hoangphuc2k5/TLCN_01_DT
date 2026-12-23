const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'isolated-material-permissions';
const f = require('../common/fixtures/business-fixture')();
const app = require('../../app');
let server, origin;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}/v1/api`;
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });
const call = async (actor, path = '/materials', method = 'GET', body) => {
  const response = await fetch(origin + path, { method, headers: {
    Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json',
  }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, ...(await response.json()) };
};
const create = (actor, body) => call(actor, '/materials', 'POST', { title: 'Synthetic scoped material', fileUrl: 'https://example.invalid/material', ...body });

test('a subject-only material requires that teacher subject assignment even when class is omitted', async () => {
  const lit = await f.models.subject.create({ schoolId: f.school._id, name: 'Literature', code: 'LIT_MATERIAL' });
  await f.models['teacher-assignment'].create({ schoolId: f.school._id, teacherId: f.otherTeacher._id, classId: f.cls._id, subjectId: lit._id, academicYearId: f.year._id });
  assert.equal((await create(f.otherTeacher, { subjectId: f.subject._id })).status, 403);
  assert.equal((await create(f.otherTeacher, { subjectId: f.subject._id, classId: f.cls._id })).status, 403);
  assert.equal(await f.models['learning-material'].countDocuments(), 0);
  const own = await create(f.otherTeacher, { subjectId: lit._id });
  assert.equal(own.status, 201, own.EM); assert.equal(own.data.subjectId, String(lit._id)); assert.equal(own.data.classId, null);
  await f.models['teacher-assignment'].deleteMany({ teacherId: f.otherTeacher._id });
  assert.equal((await create(f.otherTeacher, { subjectId: lit._id })).status, 403);
});

test('homeroom status does not bypass a missing subject assignment and generic materials remain supported', async () => {
  await f.models['teacher-assignment'].deleteMany({});
  assert.equal((await create(f.teacher, { subjectId: f.subject._id })).status, 403);
  assert.equal((await create(f.teacher, { classId: f.cls._id, subjectId: f.subject._id })).status, 403);
  assert.equal((await create(f.teacher, { classId: f.cls._id })).status, 403);
  assert.equal((await create(f.teacher, { isShared: false })).status, 201);
});

test('class and subject must match the same assignment and class academic year', async () => {
  const lit = await f.models.subject.create({ schoolId: f.school._id, name: 'Literature', code: 'LIT_PAIRS' });
  const otherClass = await f.models.class.create({ schoolId: f.school._id, academicYearId: f.year._id, name: 'Other scope class', gradeLevel: 10 });
  await f.models['teacher-assignment'].create({ schoolId: f.school._id, teacherId: f.teacher._id, classId: otherClass._id, subjectId: lit._id, academicYearId: f.year._id });
  for (const body of [{ classId: f.cls._id, subjectId: lit._id }, { classId: otherClass._id, subjectId: f.subject._id }]) assert.equal((await create(f.teacher, body)).status, 403);
  assert.equal((await create(f.teacher, { classId: otherClass._id, subjectId: lit._id })).status, 201);
  await f.models['teacher-assignment'].updateOne({ _id: f.assignment._id }, { academicYearId: f.foreignYear._id });
  assert.equal((await create(f.teacher, { classId: f.cls._id, subjectId: f.subject._id })).status, 403);
});

test('boolean and multipart-style sharing values have the same explicit meaning and private links stay hidden', async () => {
  for (const value of [false, 'false', true, 'true', undefined]) {
    const result = await create(f.teacher, value === undefined ? {} : { isShared: value });
    assert.equal(result.status, 201, result.EM);
    const expected = value !== false && value !== 'false';
    assert.equal(result.data.isShared, expected);
    const peer = await call(f.otherTeacher), student = await call(f.student);
    assert.equal(peer.data.some(m => m._id === result.data._id), expected);
    assert.equal(student.data.some(m => m._id === result.data._id), expected);
  }
});

test('invalid sharing values are rejected without creating public material', async () => {
  for (const value of [null, 0, 1, '', 'False', 'yes', [], {}, ['false']]) assert.equal((await create(f.teacher, { isShared: value })).status, 400);
  assert.equal(await f.models['learning-material'].countDocuments(), 0);
});

test('tenant scope, ownership and RBAC remain in force for shared and private materials', async () => {
  assert.equal((await create(f.teacher, { schoolId: f.foreignSchool._id })).status, 403);
  const foreignSubject = await f.models.subject.create({ schoolId: f.foreignSchool._id, name: 'Foreign', code: 'FOREIGN_MATERIAL' });
  assert.equal((await create(f.teacher, { subjectId: foreignSubject._id })).status, 403);
  const material = await create(f.teacher, { classId: f.cls._id, subjectId: f.subject._id, isShared: false, uploadedBy: f.otherTeacher._id });
  assert.equal(material.status, 201); assert.equal(material.data.uploadedBy, String(f.teacher._id));
  assert.equal((await call(f.otherTeacher)).data.length, 0);
  assert.equal((await call(f.student)).data.length, 0);
  assert.equal((await call(f.parent)).data.length, 0);
  assert.equal((await call(f.otherTeacher, `/materials/${material.data._id}`, 'DELETE')).status, 403);
  assert.equal((await call(f.otherTeacher, `/materials/${material.data._id}/downloads`)).status, 404);
  assert.equal((await call(f.teacher, `/materials/${material.data._id}/downloads`)).status, 200);
  assert.equal((await create(f.admin, {})).status, 403);
  assert.equal((await create(f.superAdmin, { schoolId: f.school._id, subjectId: f.subject._id })).status, 201);
});
