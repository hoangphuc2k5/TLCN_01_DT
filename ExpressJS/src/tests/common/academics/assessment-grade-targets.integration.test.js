const { test } = require('node:test');
const assert = require('node:assert/strict');
const f = require('../fixtures/business-fixture')();
const target = (type = 'ORAL', oralSlot = 2) => ({ semester: 2, type, ...(type === 'ORAL' ? { oralSlot } : {}) });
const refs = () => ({ classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id });
const createHomework = gradeTarget => f.services.homework.createHomework(f.teacher, { ...refs(), title: 'QA Target Homework', dueAt: new Date(Date.now() + 86400000), maxScore: 20, gradeTarget });
async function homeworkResult(gradeTarget, score = 15) {
  const homework = await createHomework(gradeTarget);
  await f.services.homework.publishHomework(f.teacher, homework._id);
  const submission = await f.services.homework.submitHomework(f.student, homework._id, { answerText: 'QA answer' });
  const result = await f.services.homework.gradeSubmission(f.teacher, submission._id, { score });
  return { homework, submission: result };
}
const questions = () => [{ type: 'MCQ', prompt: 'QA 1+1?', options: [{ key: 'A', text: '2' }, { key: 'B', text: '3' }], correctKey: 'A', points: 2 }];
const createExam = extra => f.services.exam.createExam(f.teacher, { ...refs(), title: 'QA Target Exam', questions: questions(), status: 'PUBLISHED', gradeTarget: target('FINAL'), ...extra });
async function take(exam, key = 'A') {
  const attempt = await f.services.exam.startAttempt(f.student, exam._id);
  return f.services.exam.submitAttempt(f.student, attempt._id, [{ questionId: exam.questions[0]._id, answerKey: key }]);
}
const rejects = (work, code) => assert.rejects(work, error => error.statusCode === code);

test('homework auto-sync normalizes to ten, preserves oral position and retry is idempotent', async () => {
  const { submission } = await homeworkResult(target());
  assert.equal(submission.gradeSyncStatus, 'SYNCED');
  const first = await f.models.grade.findOne({ studentId: f.student._id });
  assert.equal(first.scores[0].score, 7.5); assert.equal(first.scores[0].oralSlot, 2);
  assert.equal(first.scores[0].targeted, true);
  const retried = await f.services.grade.syncHomeworkScore(f.teacher, submission._id);
  assert.equal(retried.scores.length, 1); assert.equal(String(retried.scores[0]._id), String(first.scores[0]._id));
  await rejects(() => f.services.grade.syncHomeworkScore(f.teacher, submission._id, { semester: 1 }), 400);
});
test('each selected assessment column lands in the intended type and fixed weight', async () => {
  for (const config of [target('ORAL', 1), target('ORAL', 2), target('ORAL', 3), target('QUIZ_15'), target('MIDTERM'), target('FINAL')]) {
    assert.equal((await homeworkResult(config, 0)).submission.gradeSyncStatus, 'SYNCED');
  }
  const grade = await f.models.grade.findOne({ studentId: f.student._id });
  assert.equal(grade.scores.length, 6);
  assert.deepEqual(grade.scores.map(item => item.weight), [1, 1, 1, 1, 2, 3]);
  assert.equal(grade.average, 0);
});
test('a regraded homework updates the same configured grade column without adding a score', async () => {
  const { submission } = await homeworkResult(target(), 15);
  const prior = await f.models.grade.findOne({ studentId: f.student._id, semester: 2 });
  const revised = await f.services.homework.gradeSubmission(f.teacher, submission._id, { score: 18, feedback: 'Revised', expectedUpdatedAt: submission.updatedAt.toISOString() });
  assert.equal(revised.gradeSyncStatus, 'SYNCED');
  assert.equal(revised.score, 18);
  const grade = await f.models.grade.findById(prior._id);
  assert.equal(grade.scores.length, 1);
  assert.equal(String(grade.scores[0]._id), String(prior.scores[0]._id));
  assert.equal(grade.scores[0].oralSlot, 2);
  assert.equal(grade.scores[0].score, 9);
});

test('an occupied manual column is preserved, grading succeeds and failed sync can be retried after correction', async () => {
  await f.services.grade.upsertGrade(f.teacher, { ...refs(), studentId: f.student._id, semester: 2, scores: [{ type: 'ORAL', oralSlot: 2, score: 9, weight: 1 }] });
  const { submission } = await homeworkResult(target());
  assert.equal(submission.status, 'GRADED'); assert.equal(submission.gradeSyncStatus, 'FAILED');
  assert.match(submission.gradeSyncError, /đã có điểm khác/);
  assert.equal((await f.models.grade.findOne()).scores[0].score, 9);
  await f.services.grade.upsertGrade(f.teacher, { ...refs(), studentId: f.student._id, semester: 2, scores: [] });
  await f.services.grade.syncHomeworkScore(f.teacher, submission._id);
  assert.equal((await f.models['homework-submission'].findById(submission._id)).gradeSyncStatus, 'SYNCED');
});
test('syncing an assessment preserves legacy oral scores and reserves their positions before choosing a free column', async () => {
  await f.models.grade.create({ ...refs(), schoolId: f.school._id, studentId: f.student._id, teacherId: f.teacher._id, semester: 2,
    scores: [{ type: 'ORAL', oralSlot: 2, score: 6 }, { type: 'ORAL', score: 7 }] });
  const { submission } = await homeworkResult(target('ORAL', 3), 18);
  assert.equal(submission.gradeSyncStatus, 'SYNCED');
  const grade = await f.models.grade.findOne({ studentId: f.student._id });
  assert.deepEqual(grade.scores.map(item => [item.oralSlot, item.score]), [[2, 6], [1, 7], [3, 9]]);
});
test('a full legacy oral gradebook rejects assessment synchronization without changing saved manual scores', async () => {
  const grade = await f.models.grade.create({ ...refs(), schoolId: f.school._id, studentId: f.student._id, teacherId: f.teacher._id, semester: 2,
    scores: [6, 7, 8].map(score => ({ type: 'ORAL', score })) });
  const before = JSON.stringify(grade.scores);
  const { submission } = await homeworkResult(target('ORAL', 2));
  assert.equal(submission.gradeSyncStatus, 'FAILED'); assert.match(submission.gradeSyncError, /đã có điểm khác/);
  assert.equal(JSON.stringify((await f.models.grade.findById(grade._id)).scores), before);
});
test('assessment targets reject invalid slots, semesters, missing exam identity and actors without grade permission', async () => {
  for (const config of [{ semester: 3, type: 'FINAL' }, { semester: 1, type: 'ORAL' }, { semester: 1, type: 'UNKNOWN' }]) await rejects(() => createHomework(config), 400);
  await rejects(() => createExam({ subjectId: null }), 400);
  await rejects(() => f.services.homework.createHomework(f.otherTeacher, { ...refs(), teacherId: f.teacher._id, title: 'Denied teacher', dueAt: new Date(Date.now() + 86400000), gradeTarget: target() }), 403);
  await f.models.role.create({ code: 'QA_EXAM_ONLY', name: 'QA Exam Only', level: 40, permissions: [{ resource: 'exams', actions: ['view', 'create', 'update'] }] });
  await f.services['role-permission-cache'].reload();
  const actor = await f.user('qa-exam-only', 'QA_EXAM_ONLY');
  await rejects(() => f.services.exam.createExam(actor, { ...refs(), title: 'Denied target', gradeTarget: target('FINAL') }), 403);
});
test('exam auto-sync waits for publication of results and protects linked scores from manual replacement', async () => {
  const exam = await createExam({ showResults: false });
  const attempt = await take(exam);
  assert.equal(attempt.score, null); assert.equal(await f.models.grade.countDocuments(), 0);
  await rejects(() => f.services.grade.syncExamScore(f.teacher, attempt._id), 409);
  await f.services.exam.updateExam(f.teacher, exam._id, { showResults: true });
  const grade = await f.models.grade.findOne();
  assert.equal(grade.scores[0].type, 'FINAL'); assert.equal(grade.scores[0].weight, 3); assert.equal(grade.average, 10);
  const saved = await f.services.grade.upsertGrade(f.teacher, { ...refs(), studentId: f.student._id, semester: 2, scores: [{ type: 'ORAL', score: 6, weight: 1 }] });
  assert.equal(saved.scores.filter(item => item.sourceExamId).length, 1);
  await rejects(() => f.services.grade.addScore(f.teacher, grade._id, { type: 'FINAL', score: 10, sourceAttemptId: attempt._id }), 400);
  await rejects(() => f.services.grade.syncExamScore(f.foreignStudent, attempt._id), 404);
});
test('pending essays do not enter the gradebook until final grading finishes', async () => {
  const exam = await createExam({ gradeTarget: target('MIDTERM'), questions: [...questions(), { type: 'ESSAY', prompt: 'QA Explain', points: 2 }] });
  const started = await f.services.exam.startAttempt(f.student, exam._id);
  await f.services.exam.submitAttempt(f.student, started._id, [{ questionId: exam.questions[0]._id, answerKey: 'A' }, { questionId: exam.questions[1]._id, answerText: 'QA reasoning' }]);
  assert.equal(await f.models.grade.countDocuments(), 0);
  const graded = await f.services.exam.gradeEssay(f.teacher, started._id, [{ questionId: exam.questions[1]._id, pointsAwarded: 1 }]);
  assert.equal(graded.gradeSyncStatus, 'SYNCED'); assert.equal((await f.models.grade.findOne()).average, 7.5);
  const before = await f.models.grade.findOne();
  const revised = await f.services.exam.gradeEssay(f.teacher, started._id, [{ questionId: exam.questions[1]._id, pointsAwarded: 2 }], graded.updatedAt.toISOString());
  assert.equal(revised.gradeSyncStatus, 'SYNCED');
  assert.equal(revised.score, 4);
  const after = await f.models.grade.findById(before._id);
  assert.equal(after.scores.length, 1); assert.equal(after.average, 10);
  assert.equal(String(after.scores[0]._id), String(before.scores[0]._id));
  await rejects(() => f.services.exam.gradeEssay(f.teacher, started._id, [{ questionId: exam.questions[1]._id, pointsAwarded: 0 }], graded.updatedAt.toISOString()), 409);
});
test('multiple attempts use the latest completed result and a retry of an earlier attempt cannot roll it back', async () => {
  const exam = await createExam({ maxAttempts: 2 });
  const first = await take(exam, 'A');
  const second = await take(exam, 'B');
  const grade = await f.services.grade.syncExamScore(f.teacher, first._id);
  assert.equal(grade.scores.length, 1); assert.equal(grade.average, 0);
  assert.equal(String(grade.scores[0].sourceAttemptId), String(second._id));
  await rejects(() => f.services.exam.updateExam(f.teacher, exam._id, { gradeTarget: target('MIDTERM') }), 409);
});
test('automatic exam sync rechecks current creator permissions and exposes a retryable failure', async () => {
  const exam = await createExam();
  await f.models.role.create({ code: 'QA_NO_GRADES', name: 'QA No Grades', level: 40, permissions: [{ resource: 'exams', actions: ['view', 'update'] }] });
  await f.services['role-permission-cache'].reload();
  await f.models.user.updateOne({ _id: f.teacher._id }, { role: 'QA_NO_GRADES' });
  const attempt = await take(exam);
  assert.equal(attempt.gradeSyncStatus, 'FAILED'); assert.equal(await f.models.grade.countDocuments(), 0);
  assert.match(attempt.gradeSyncError, /Không có quyền/);
});
test('exam grade targets retain their academic year if the class is later reassigned', async () => {
  const exam = await createExam();
  assert.equal(String(exam.academicYearId), String(f.year._id));
  const nextYear = await f.models['academic-year'].create({ schoolId: f.school._id, name: '2027-2028', startDate: '2027-08-01', endDate: '2028-07-01' });
  await f.models.class.updateOne({ _id: f.cls._id }, { academicYearId: nextYear._id });
  const attempt = await take(exam);
  assert.equal(attempt.gradeSyncStatus, 'FAILED');
  assert.equal(await f.models.grade.countDocuments(), 0);
});
