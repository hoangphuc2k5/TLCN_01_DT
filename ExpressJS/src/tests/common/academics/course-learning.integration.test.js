const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'isolated-course-learning';
const f = require('../fixtures/business-fixture')();
const app = require('../../../app');
let server, origin;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = 'http://127.0.0.1:' + server.address().port + '/v1/api';
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });

const call = async (actor, path, method = 'GET', body) => {
  const response = await fetch(origin + path, { method, headers: {
    Authorization: 'Bearer ' + jwt.sign({ _id: actor._id }, process.env.JWT_SECRET), 'Content-Type': 'application/json',
  }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, ...(await response.json()) };
};
const question = { type: 'MCQ', prompt: '2 + 2?', options: [{ key: 'A', text: '4' }, { key: 'B', text: '5' }], correctKey: 'A', points: 2 };
const same = (actual, expected) => assert.equal(String(actual), String(expected));

test('course API groups only assigned subjects, places visible scoped resources and reuses the course', async () => {
  const lists = await Promise.all([call(f.teacher, '/courses'), call(f.student, '/courses')]);
  for (const list of lists) { assert.equal(list.status, 200, list.EM); assert.equal(list.data.length, 1); }
  const courseId = lists[0].data[0]._id;
  same(lists[1].data[0]._id, courseId);
  same((await call(f.teacher, '/courses')).data[0]._id, courseId);
  assert.equal(await f.models.course.countDocuments(), 1);
  assert.equal((await call(f.otherTeacher, '/courses')).data.length, 0);
  assert.equal((await call(f.foreignStudent, '/courses/' + courseId)).status, 404);

  const section = await call(f.teacher, '/courses/' + courseId + '/sections', 'POST', { title: 'Chapter 1', semester: 1 });
  assert.equal(section.status, 201, section.EM);
  assert.equal((await call(f.student, '/courses/' + courseId + '/sections', 'POST', { title: 'Denied', semester: 1 })).status, 403);
  const refs = { classId: f.cls._id, subjectId: f.subject._id };
  const material = await call(f.teacher, '/materials', 'POST', { ...refs, title: 'Shared', fileUrl: 'https://example.invalid/shared' });
  const privateMaterial = await call(f.teacher, '/materials', 'POST', { ...refs, title: 'Private', isShared: false, fileUrl: 'https://example.invalid/private' });
  assert.equal(material.status, 201, material.EM);
  assert.equal(privateMaterial.status, 201, privateMaterial.EM);

  const placement = await call(f.teacher, '/courses/' + courseId + '/items', 'PUT', { type: 'MATERIAL', resourceId: material.data._id, sectionId: section.data._id });
  assert.equal(placement.status, 200, placement.EM);
  const detail = await call(f.student, '/courses/' + courseId);
  assert.equal(detail.status, 200, detail.EM);
  assert.equal(detail.data.sections[0].items.length, 0);
  assert.equal(detail.data.sections[1].items.length, 1);
  same(detail.data.sections[1].items[0].resourceId, material.data._id);
  await f.models['teacher-assignment'].deleteOne({ _id: f.assignment._id });
  assert.equal((await call(f.teacher, '/courses/' + courseId)).status, 404);
});

test('question-based homework shares exam authoring, schedule, roster and grading', async () => {
  const exam = await call(f.teacher, '/exams', 'POST', { classId: f.cls._id, subjectId: f.subject._id, title: 'Practice', activityType: 'HOMEWORK', questions: [question], showResults: false });
  assert.equal(exam.status, 201, exam.EM);
  const id = exam.data._id;
  assert.equal((await call(f.teacher, '/exams/' + id, 'PUT', { status: 'PUBLISHED' })).status, 400);
  const future = await call(f.teacher, '/exams/' + id, 'PUT', { status: 'PUBLISHED', startAt: new Date(Date.now() + 600000), endAt: new Date(Date.now() + 86400000) });
  assert.equal(future.status, 200, future.EM);
  assert.equal((await call(f.student, '/exams/' + id)).data.questions.length, 0);
  assert.equal((await call(f.student, '/exams/' + id + '/attempts', 'POST')).status, 400);
  assert.equal((await call(f.teacher, '/exams/' + id, 'PUT', { title: 'Changed' })).status, 409);
  const roster = await call(f.teacher, '/exams/' + id + '/roster');
  assert.equal(roster.status, 200, roster.EM);
  assert.equal(roster.data.length, 2);
  assert.ok(roster.data.every(row => row.attempts.length === 0));
  assert.equal((await call(f.student, '/exams/' + id + '/roster')).status, 403);

  // Advance the start window in the isolated fixture to exercise the live path.
  await f.models.exam.updateOne({ _id: id }, { startAt: new Date(Date.now() - 1000) });
  const attempt = await call(f.student, '/exams/' + id + '/attempts', 'POST');
  assert.equal(attempt.status, 201, attempt.EM);
  const submitted = await call(f.student, '/exam-attempts/' + attempt.data._id + '/submit', 'POST', { answers: [{ questionId: exam.data.questions[0]._id, answerKey: 'A' }] });
  assert.equal(submitted.status, 200, submitted.EM);
  assert.equal(submitted.data.score, null);
  await call(f.teacher, '/exams/' + id, 'PUT', { showResults: true });
  assert.equal((await call(f.student, '/exam-attempts?activityType=HOMEWORK')).data[0].score, 2);
  assert.equal((await call(f.student, '/exams?activityType=EXAM')).data.length, 0);
  const completed = await call(f.teacher, '/exams/' + id + '/roster');
  assert.equal(completed.data.filter(row => row.attempts.length).length, 1);
  const courseId = (await call(f.student, '/courses')).data[0]._id;
  const course = await call(f.student, '/courses/' + courseId);
  assert.equal(course.data.sections[0].items[0].activityType, 'HOMEWORK');
});
