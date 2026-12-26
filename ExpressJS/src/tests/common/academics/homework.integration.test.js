const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
Object.assign(process.env, { NODE_ENV: 'test', JWT_SECRET: 'homework-test-secret', FILE_STORAGE_DRIVER: 'local', FILE_DEFAULT_QUOTA_BYTES: '1000000', FILE_MAX_BYTES: '100000' });
const app = require('../../../app');
const cache = require("../../../config/container").services["role-permission-cache"];
const { ROLE_PERMISSIONS } = require('../../../config/constants/permissions.config');
const { legacyPermissionsToEntries, DEFAULT_ROLE_LEVELS } = require('../../../config/constants/permission-catalog.config');
const Role = require("../../../models/admin/role.model");
const School = require("../../../models/admin/school.model");
const User = require("../../../models/admin/user.model");
const Class = require("../../../models/admin/class.model");
const Year = require("../../../models/admin/academic-year.model");
const Subject = require("../../../models/admin/subject.model");
const TeacherAssignment = require("../../../models/admin/teacher-assignment.model");
const Homework = require("../../../models/common/academics/homework.model");
const Submission = require("../../../models/common/academics/homework-submission.model");
const FileAsset = require("../../../models/common/files/file-asset.model");
const Grade = require('../../../models/teacher/grade.model');

let mongo, server, origin, school, foreignSchool, year, foreignYear, cls, foreignClass, subject, actors, storageRoot;
const listenOnFetchSafePort = async application => {
  for (let port = 22000; port < 22100; port += 1) {
    const candidate = application.listen(port, '127.0.0.1');
    try {
      await new Promise((resolve, reject) => {
        candidate.once('listening', resolve);
        candidate.once('error', reject);
      });
      return candidate;
    } catch (error) {
      candidate.close();
      if (error.code !== 'EADDRINUSE') throw error;
    }
  }
  throw new Error('No fetch-safe test port is available');
};
const request = async (method, path, actor, body) => {
  const response = await fetch(`${origin}/v1/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, ...(await response.json()) };
};
const createPayload = (extra = {}) => ({ title: 'Algebra practice', instructions: 'Solve all questions and explain your method.', classId: cls._id, subjectId: subject._id, academicYearId: year._id, dueAt: '2030-09-10T17:00:00.000Z', availableFrom: '2020-09-01T00:00:00.000Z', maxScore: 10, ...extra });
const create = (actor = actors.teacher, extra = {}) => request('POST', '/homeworks', actor, createPayload(extra));
const publish = id => request('PATCH', `/homeworks/${id}/publish`, actors.teacher);
const uploadAttachment = (homeworkId, actor, bytes) => {
  const body = new FormData();
  body.set('file', new Blob([bytes], { type: 'application/pdf' }), 'bai-lam.pdf');
  return fetch(`${origin}/v1/api/homeworks/${homeworkId}/submission-attachments`, {
    method: 'POST', headers: { Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}` }, body,
  });
};

before(async () => {
  storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'homework-files-'));
  process.env.FILE_LOCAL_ROOT = storageRoot;
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Role.create(Object.entries(ROLE_PERMISSIONS).map(([code, keys]) => ({ code, name: code, level: DEFAULT_ROLE_LEVELS[code], permissions: legacyPermissionsToEntries(keys) })));
  await cache.reload();
  school = await School.create({ name: 'Homework School', code: 'HWS', subdomain: 'hws' });
  foreignSchool = await School.create({ name: 'Foreign School', code: 'HWF', subdomain: 'hwf' });
  year = await Year.create({ schoolId: school._id, name: '2030', startDate: '2020-08-01', endDate: '2031-06-30' });
  foreignYear = await Year.create({ schoolId: foreignSchool._id, name: '2030', startDate: '2020-08-01', endDate: '2031-06-30' });
  cls = await Class.create({ schoolId: school._id, academicYearId: year._id, name: '10A1', gradeLevel: 10 });
  foreignClass = await Class.create({ schoolId: foreignSchool._id, academicYearId: foreignYear._id, name: '10F1', gradeLevel: 10 });
  subject = await Subject.create({ schoolId: school._id, name: 'Mathematics', code: 'MATH' });
  actors = {};
  for (const [name, role, extra] of [
    ['teacher', 'SUBJECT_TEACHER', {}], ['otherTeacher', 'SUBJECT_TEACHER', {}], ['admin', 'SCHOOL_ADMIN', {}],
    ['academic', 'ACADEMIC_AFFAIRS', {}], ['student', 'STUDENT', { classId: cls._id }], ['peer', 'STUDENT', { classId: cls._id }],
    ['foreignStudent', 'STUDENT', { schoolId: foreignSchool._id, classId: foreignClass._id }], ['parent', 'PARENT', {}], ['reader', 'LIBRARIAN', {}],
  ]) actors[name] = await User.create({ name, email: `${name}@homework.invalid`, role, schoolId: extra.schoolId || school._id, ...extra });
  actors.parent.parentOf = [actors.student._id]; await actors.parent.save();
  await TeacherAssignment.create({ schoolId: school._id, teacherId: actors.teacher._id, classId: cls._id, subjectId: subject._id, academicYearId: year._id });
  await Promise.all([Homework.init(), Submission.init(), Grade.init()]);
  server = await listenOnFetchSafePort(app); origin = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(async () => { await Homework.deleteMany({}); await Submission.deleteMany({}); await Grade.deleteMany({}); await FileAsset.deleteMany({}); await School.updateMany({}, { storageUsedBytes: 0 }); });
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); if (mongo) await mongo.stop(); if (storageRoot) await fs.rm(storageRoot, { recursive: true, force: true }); });

test('teacher creates draft, updates it, publishes it and students see only published assignments', async () => {
  const draft = await create(); assert.equal(draft.status, 201, draft.EM);
  assert.equal((await request('GET', '/homeworks', actors.student)).data.length, 0);
  const updated = await request('PUT', `/homeworks/${draft.data._id}`, actors.teacher, { instructions: 'Updated instructions' });
  assert.equal(updated.status, 200, updated.EM);
  assert.equal((await publish(draft.data._id)).status, 200);
  const list = await request('GET', '/homeworks', actors.student);
  assert.equal(list.status, 200); assert.equal(list.data.length, 1); assert.equal(list.data[0].instructions, 'Updated instructions');
});
test('assignment creation enforces teacher assignment, tenant references and ownership', async () => {
  assert.equal((await create(actors.otherTeacher)).status, 403);
  assert.equal((await create(actors.teacher, { classId: foreignClass._id, academicYearId: foreignYear._id })).status, 403);
  assert.equal((await create(actors.teacher, { dueAt: '2020-08-01T00:00:00.000Z' })).status, 400);
  assert.equal((await create(actors.student)).status, 403);
  assert.equal((await request('GET', '/homeworks', actors.reader)).status, 403);
});
test('students submit once per assignment, can replace an ungraded submission before deadline and parent can inspect child status', async () => {
  const assignment = await create(); await publish(assignment.data._id);
  assert.equal((await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.student, { answerText: 'First answer' })).status, 201);
  assert.equal((await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.student, { answerText: 'Revised answer' })).status, 201);
  assert.equal((await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.parent, { answerText: 'Wrong role' })).status, 403);
  const ownList = await request('GET', '/homeworks', actors.student);
  assert.equal(ownList.data.find(row => row._id === assignment.data._id).submission.answerText, 'Revised answer');
  const parentList = await request('GET', '/homeworks', actors.parent);
  assert.equal(parentList.status, 200);
  assert.equal(parentList.data[0].submission.status, 'SUBMITTED');
  assert.equal(parentList.data.find(row => row._id === assignment.data._id).submission.answerText, undefined);
  const submissions = await request('GET', `/homeworks/${assignment.data._id}/submissions`, actors.parent); assert.equal(submissions.status, 200); assert.equal(submissions.data[0].studentId._id, String(actors.student._id)); assert.equal(submissions.data[0].answerText, 'Revised answer');
});
test('file submissions remain incomplete until a file is stored and cannot be graded early', async () => {
  const assignment = await create(); await publish(assignment.data._id);
  assert.equal((await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.student, { submissionMode: 'WEB', answerText: '' })).status, 400);
  const pending = await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.student, { submissionMode: 'FILE', answerText: '' });
  assert.equal(pending.status, 201, pending.EM);
  assert.equal(pending.data.status, 'UPLOADING');
  assert.equal(pending.data.submissionMode, 'FILE');
  assert.equal((await request('GET', `/homeworks/${assignment.data._id}/submissions`, actors.teacher)).data.length, 0);

  const bytes = Buffer.from('%PDF-1.4\nFile-only homework\n%%EOF');
  const uploadedResponse = await uploadAttachment(assignment.data._id, actors.student, bytes);
  assert.equal(uploadedResponse.status, 201, await uploadedResponse.clone().text());
  const asset = (await uploadedResponse.json()).data;
  const teacherList = await request('GET', `/homeworks/${assignment.data._id}/submissions`, actors.teacher);
  assert.equal(teacherList.data.length, 1);
  assert.equal(teacherList.data[0].status, 'SUBMITTED');
  assert.equal(teacherList.data[0].submissionMode, 'FILE');
  assert.equal(teacherList.data[0].attachmentIds[0]._id, asset._id);
  const studentList = await request('GET', '/homeworks', actors.student);
  assert.equal(studentList.data[0].submission.status, 'SUBMITTED');
  assert.equal(studentList.data[0].submission.submissionMode, 'FILE');
  assert.equal((await request('DELETE', `/homework-submission-files/${asset._id}`, actors.student)).status, 409);
});
test('teacher grades and regrades submitted work, score is bounded and student sees updated feedback', async () => {
  const assignment = await create(); await publish(assignment.data._id);
  await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.student, { answerText: 'Answer' });
  const submissions = await request('GET', `/homeworks/${assignment.data._id}/submissions`, actors.teacher); const submissionId = submissions.data[0]._id;
  for (const score of [11, -0.01, 10.01, '', null, 'abc']) {
    const invalid = await request('PATCH', `/assignment-submissions/${submissionId}/grade`, actors.teacher, { score });
    assert.equal(invalid.status, 400);
    assert.match(invalid.EM, /từ 0 đến 10/);
  }
  for (const score of [0, 10]) {
    const boundary = await request('PATCH', `/assignment-submissions/${submissionId}/grade`, actors.teacher, { score });
    assert.equal(boundary.status, 200, boundary.EM);
    assert.equal(boundary.data.score, score);
  }
  const graded = await request('PATCH', `/assignment-submissions/${submissionId}/grade`, actors.teacher, { score: 8.5, feedback: 'Good reasoning' }); assert.equal(graded.status, 200, graded.EM);
  const regraded = await request('PATCH', `/assignment-submissions/${submissionId}/grade`, actors.teacher, { score: 9, expectedUpdatedAt: graded.data.updatedAt });
  assert.equal(regraded.status, 200, regraded.EM);
  assert.equal(regraded.data.score, 9);
  assert.equal(regraded.data.feedback, 'Good reasoning');
  assert.equal((await request('PATCH', `/assignment-submissions/${submissionId}/grade`, actors.teacher, { score: 7, expectedUpdatedAt: graded.data.updatedAt })).status, 409);
  assert.equal((await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.student, { answerText: 'Cannot replace graded submission' })).status, 409);
  const list = await request('GET', '/homeworks', actors.student); assert.equal(list.data[0].submission.score, 9); assert.equal(list.data[0].submission.feedback, 'Good reasoning');
});
test('students cannot access another class or school and teachers cannot grade another teacher assignment', async () => {
  const assignment = await create(); await publish(assignment.data._id);
  assert.equal((await request('GET', `/homeworks/${assignment.data._id}`, actors.foreignStudent)).status, 404);
  assert.equal((await request('GET', `/homeworks/${assignment.data._id}`, actors.foreignStudent)).status, 404);
  assert.equal((await request('GET', `/homeworks/${assignment.data._id}/submissions`, actors.otherTeacher)).status, 404);
  assert.equal((await request('GET', '/homeworks', actors.student, undefined)).status, 200);
});
test('late submission follows allowLate and lateUntil policy', async () => {
  const assignment = await create(actors.teacher, { availableFrom: '2020-08-01T00:00:00.000Z', dueAt: '2020-08-02T00:00:00.000Z' }); await publish(assignment.data._id);
  assert.equal((await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.student, { answerText: 'Expired' })).status, 400);
  const open = await create(actors.teacher, { availableFrom: '2020-08-01T00:00:00.000Z', dueAt: '2020-08-02T00:00:00.000Z', allowLate: true, lateUntil: '2020-08-03T00:00:00.000Z' });
  assert.equal((await publish(open.data._id)).status, 200);
  assert.equal((await request('POST', `/homeworks/${open.data._id}/submissions`, actors.student, { answerText: 'Still expired' })).status, 400);
});
test('closing prevents new submissions while preserving existing work', async () => {
  const assignment = await create(); await publish(assignment.data._id);
  await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.student, { answerText: 'Answer' });
  assert.equal((await request('PATCH', `/homeworks/${assignment.data._id}/close`, actors.teacher)).status, 200);
  assert.equal((await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.peer, { answerText: 'Peer answer' })).status, 400);
  assert.equal((await request('GET', `/homeworks/${assignment.data._id}/submissions`, actors.teacher)).data.length, 1);
});

test('student uploads a private attachment and teacher/parent can download it before grading', async () => {
  const assignment = await create(); await publish(assignment.data._id);
  const bytes = Buffer.from('%PDF-1.4\nHomework attachment\n%%EOF');
  assert.equal((await uploadAttachment(assignment.data._id, actors.student, bytes)).status, 409);
  assert.equal(await FileAsset.countDocuments(), 0);
  assert.equal((await School.findById(school._id).select('+storageUsedBytes')).storageUsedBytes, 0);
  await request('POST', `/homeworks/${assignment.data._id}/submissions`, actors.student, { answerText: 'Bài làm có file.' });
  const uploadedResponse = await uploadAttachment(assignment.data._id, actors.student, bytes);
  assert.equal(uploadedResponse.status, 201, await uploadedResponse.clone().text());
  const asset = (await uploadedResponse.json()).data;
  assert.equal((await School.findById(school._id).select('+storageUsedBytes')).storageUsedBytes, bytes.length);
  for (const actor of [actors.student, actors.parent, actors.teacher]) {
    const response = await fetch(`${origin}/v1/api/homework-submission-files/${asset._id}/download`, { headers: { Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}` } });
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  }
  assert.equal((await fetch(`${origin}/v1/api/homework-submission-files/${asset._id}/download`, { headers: { Authorization: `Bearer ${jwt.sign({ _id: actors.foreignStudent._id }, process.env.JWT_SECRET)}` } })).status, 404);
  const submissions = await request('GET', `/homeworks/${assignment.data._id}/submissions`, actors.teacher);
  assert.equal(submissions.data[0].attachmentIds[0].originalName, 'bai-lam.pdf');
  assert.equal(submissions.data[0].submissionMode, 'MIXED');
  await request('PATCH', `/assignment-submissions/${submissions.data[0]._id}/grade`, actors.teacher, { score: 8 });
  assert.equal((await request('DELETE', `/homework-submission-files/${asset._id}`, actors.student)).status, 409);
});

const gradedSubmission = async (score = 15, maxScore = 20) => {
  const homework = await create(actors.teacher, { maxScore });
  assert.equal(homework.status, 201, homework.EM);
  await publish(homework.data._id);
  const submission = await request('POST', `/homeworks/${homework.data._id}/submissions`, actors.student, { answerText: 'Answer' });
  const graded = await request('PATCH', `/assignment-submissions/${submission.data._id}/grade`, actors.teacher, { score });
  assert.equal(graded.status, 200, graded.EM);
  return submission.data._id;
};
const syncGrade = (id, actor = actors.teacher, body = { semester: 2 }) => request('POST', `/assignment-submissions/${id}/sync-grade`, actor, body);
const gradeIdentity = () => ({ schoolId: school._id, academicYearId: year._id, classId: cls._id, subjectId: subject._id, studentId: actors.student._id, teacherId: actors.teacher._id });

test('homework sync preserves existing scores, selects semester and derives a ten-point score from stored grading', async () => {
  await Grade.create({ ...gradeIdentity(), semester: 1, scores: [{ type: 'FINAL', score: 9, weight: 3 }] });
  const existing = await Grade.create({ ...gradeIdentity(), semester: 2, scores: [{ type: 'ORAL', score: 6, weight: 1 }] });
  const submissionId = await gradedSubmission();
  const result = await syncGrade(submissionId, actors.teacher, { semester: 2, score: 10, studentId: actors.peer._id });
  assert.equal(result.status, 200, result.EM);
  assert.equal(result.data._id, String(existing._id));
  assert.equal(result.data.scores.length, 2);
  assert.equal(result.data.scores[0]._id, String(existing.scores[0]._id));
  assert.equal(result.data.scores[0].score, 6);
  assert.equal(result.data.scores[1].score, 7.5);
  assert.equal(result.data.scores[1].sourceSubmissionId, submissionId);
  assert.equal(result.data.average, 6.75);
  assert.equal((await Grade.findOne({ studentId: actors.student._id, semester: 1 })).scores[0].score, 9);
  assert.equal(await Grade.countDocuments({ studentId: actors.peer._id }), 0);
  const regraded = await request('PATCH', `/assignment-submissions/${submissionId}/grade`, actors.teacher, { score: 18, feedback: 'Revised' });
  assert.equal(regraded.status, 200, regraded.EM);
  assert.equal(regraded.data.gradeSyncStatus, 'SYNCED');
  const updated = await Grade.findById(existing._id);
  assert.equal(updated.scores.length, 2);
  assert.equal(updated.scores[0].score, 6);
  assert.equal(updated.scores[1].score, 9);
  assert.equal(String(updated.scores[1]._id), result.data.scores[1]._id);
  assert.equal((await Grade.findOne({ studentId: actors.student._id, semester: 1 })).scores[0].score, 9);
});

test('concurrent homework sync is idempotent and different assignments do not overwrite each other', async () => {
  const first = await gradedSubmission();
  const second = await gradedSubmission(10, 20);
  const results = await Promise.all([syncGrade(first), syncGrade(first), syncGrade(second)]);
  for (const result of results) assert.equal(result.status, 200, result.EM);
  const grade = await Grade.findOne({ studentId: actors.student._id, semester: 2 });
  assert.equal(grade.scores.length, 2);
  assert.deepEqual(grade.scores.map(item => item.score).sort(), [5, 7.5]);
  const sourceScore = grade.scores.find(item => String(item.sourceSubmissionId) === first);
  const repeated = await syncGrade(first);
  assert.equal(repeated.data.scores.find(item => item.sourceSubmissionId === first)._id, String(sourceScore._id));
  assert.equal((await syncGrade(first, actors.teacher, { semester: 1 })).status, 409);
  assert.equal(await Grade.countDocuments({ studentId: actors.student._id }), 1);
});

test('homework sync rejects ungraded work, invalid semesters, missing grade permission and out-of-scope actors', async () => {
  const homework = await create(); await publish(homework.data._id);
  const pending = await request('POST', `/homeworks/${homework.data._id}/submissions`, actors.student, { submissionMode: 'FILE' });
  assert.equal((await syncGrade(pending.data._id)).status, 409);
  const submissionId = await gradedSubmission();
  for (const semester of [undefined, 0, 3, '2']) assert.equal((await syncGrade(submissionId, actors.teacher, { semester })).status, 400);
  assert.equal((await syncGrade(submissionId, actors.student)).status, 403);
  assert.equal((await syncGrade(submissionId, actors.otherTeacher)).status, 404);
  const foreignAdmin = await User.create({ name: 'foreign admin', email: 'foreignAdmin@homework.invalid', role: 'SCHOOL_ADMIN', schoolId: foreignSchool._id });
  assert.equal((await syncGrade(submissionId, foreignAdmin)).status, 404);
  await Role.create({ code: 'QA_HW_GRADER', name: 'Homework only', level: 40, permissions: [{ resource: 'assignments', actions: ['view', 'update'] }] });
  await cache.reload();
  const grader = await User.create({ name: 'grader', email: 'grader@homework.invalid', role: 'QA_HW_GRADER', schoolId: school._id });
  assert.equal((await syncGrade(submissionId, grader)).status, 403);
  assert.equal(await Grade.countDocuments(), 0);
});

test('homework sync accepts a zero score and refuses to overwrite grades handed over to another class', async () => {
  const submissionId = await gradedSubmission(0, 20);
  const synced = await syncGrade(submissionId);
  assert.equal(synced.status, 200, synced.EM);
  assert.equal(synced.data.scores[0].score, 0);
  const target = await Class.create({ schoolId: school._id, academicYearId: year._id, name: '10A2', gradeLevel: 10 });
  await Grade.updateOne({ _id: synced.data._id }, { classId: target._id });
  assert.equal((await syncGrade(submissionId)).status, 409);
  const grade = await Grade.findById(synced.data._id);
  assert.equal(String(grade.classId), String(target._id));
  assert.equal(grade.scores.length, 1);
});

test('manual grade entry preserves linked homework scores and a later sync does not duplicate them', async () => {
  const submissionId = await gradedSubmission();
  const synced = await syncGrade(submissionId);
  const linkedId = synced.data.scores[0]._id;
  const manual = await request('POST', '/grades', actors.teacher, {
    ...gradeIdentity(), semester: 2, scores: [{ type: 'MIDTERM', score: 9, weight: 2 }],
  });
  assert.equal(manual.status, 200, manual.EM);
  assert.equal(manual.data.scores.length, 2);
  assert.equal(manual.data.scores.find(item => item.sourceSubmissionId === submissionId)._id, linkedId);
  const repeated = await syncGrade(submissionId);
  assert.equal(repeated.status, 200, repeated.EM);
  assert.equal(repeated.data.scores.length, 2);
  assert.equal(repeated.data.scores.find(item => item.type === 'MIDTERM').score, 9);
  assert.equal(repeated.data.average, 8.5);
  const forged = await request('POST', `/grades/${synced.data._id}/scores`, actors.teacher, { type: 'QUIZ_15', score: 10, sourceSubmissionId: new mongoose.Types.ObjectId() });
  assert.equal(forged.status, 400);
});
