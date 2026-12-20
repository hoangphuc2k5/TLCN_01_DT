const { test } = require('node:test');
const assert = require('node:assert/strict');
const ExamService = require('../../../services/common/academics/exam.service');
const f = require('../fixtures/business-fixture')();
const rejects = (operation, status) => assert.rejects(operation, error => error.statusCode === status);
const question = extra => ({ type: 'MCQ', prompt: 'Two plus two?', points: 1, options: [{ key: 'A', text: '4' }, { key: 'B', text: '5' }], correctKey: 'A', ...extra });
const input = extra => ({ title: 'Coverage exam', classId: f.cls._id, subjectId: f.subject._id, durationMinutes: 45, maxAttempts: 2, questions: [question()], ...extra });

test('exam creation/update validates publication totals, sections, attempts and question immutability', async () => {
  const s = f.services.exam;
  await rejects(() => s.createExam(f.teacher, input({ maxAttempts: 0 })), 400);
  await rejects(() => s.createExam(f.teacher, input({ status: 'PUBLISHED', questions: [] })), 400);
  await rejects(() => s.createExam(f.teacher, input({ status: 'PUBLISHED', template: 'THPT_2025' })), 400);
  const exam = await s.createExam(f.teacher, input());
  assert.equal(exam.status, 'DRAFT');
  const updated = await s.updateExam(f.teacher, exam._id, { title: 'Revised exam', questions: [question({ points: 10 })], status: 'PUBLISHED', template: 'THPT_2025' });
  assert.equal(updated.title, 'Revised exam');
  assert.equal(updated.status, 'PUBLISHED');
  await rejects(() => s.updateExam(f.teacher, exam._id, { sections: [{ key: 'one', title: '' }] }), 400);
  await rejects(() => s.updateExam(f.teacher, exam._id, { questions: [question({ points: 0 })] }), 400);
  await rejects(() => s.updateExam(f.clusterAdmin, exam._id, { title: 'Denied' }), 403);
  const attempt = await s.startAttempt(f.student, exam._id);
  await rejects(() => s.updateExam(f.teacher, exam._id, { questions: updated.questions.map(item => item.toObject()) }), 409);
  assert.equal(await f.models['exam-attempt'].countDocuments({ _id: attempt._id }), 1);
  const complete = await s.getExam(f.superAdmin, exam._id);
  assert.equal(complete.questions[0].correctKey, 'A');
});

test('section ordering, all answer formats and manual essay grading survive a complete exam lifecycle', async () => {
  const s = f.services.exam;
  const exam = await s.createExam(f.teacher, input({
    status: 'PUBLISHED', showResults: false,
    sections: [{ key: 'first', title: 'First', order: 1 }, { key: 'second', title: 'Second', order: 2 }],
    questions: [
      question({ sectionKey: 'second', order: 2 }),
      question({ type: 'MCQ_MULTI', sectionKey: 'first', correctKeys: ['A', 'B'], order: 2 }),
      { type: 'TRUE_FALSE_4', sectionKey: 'first', order: 1, prompt: 'True or false?', points: 1, statements: [true, false, true, false].map(correctAnswer => ({ text: 'Statement', correctAnswer })) },
      { type: 'SHORT_ANSWER', prompt: 'Capital?', points: 1, acceptedAnswers: ['Hà Nội'], order: 1 },
      { type: 'ESSAY', prompt: 'Explain', points: 6, order: 2 },
    ],
  }));
  const attempt = await s.startAttempt(f.student, exam._id);
  const q = exam.questions;
  assert.deepEqual(attempt.questionOrder.map(String), [q[2], q[1], q[0], q[3], q[4]].map(row => String(row._id)));
  assert.equal(String((await s.startAttempt(f.student, exam._id))._id), String(attempt._id));
  assert.equal((await s.listAttempts(f.teacher, { examId: exam._id })).length, 1);
  for (const answers of [
    [{ questionId: q[1]._id, answerKeys: ['A', 'A'] }],
    [{ questionId: q[2]._id, answerFlags: ['true'] }],
    [{ questionId: q[4]._id, answerText: 123 }],
  ]) await rejects(() => s.saveDraft(f.student, attempt._id, answers), 400);
  const answers = [
    { questionId: q[0]._id, answerKey: 'A' }, { questionId: q[1]._id, answerKeys: ['A', 'B'] },
    { questionId: q[2]._id, answerFlags: [true, false, true, false] }, { questionId: q[3]._id, answerText: 'HÀ NỘI' },
    { questionId: q[4]._id, answerText: 'A reasoned answer' },
  ];
  await s.saveDraft(f.student, attempt._id, answers);
  const submitted = await s.submitAttempt(f.student, attempt._id, answers);
  assert.equal(submitted.pendingManualGrading, 1);
  assert.equal(submitted.score, null);
  await rejects(() => s.gradeEssay(f.teacher, attempt._id, {}), 400);
  const graded = await s.gradeEssay(f.teacher, attempt._id, [{ questionId: q[4]._id, pointsAwarded: 4 }]);
  assert.equal(graded.status, 'GRADED');
  assert.equal(graded.score, 8);
  await s.updateExam(f.teacher, exam._id, { showResults: true });
  const [visible] = await s.listAttempts(f.student, { examId: exam._id });
  assert.equal(visible.score, 8);
  assert.equal(visible.scoreOutOfTen, 8);
});

test('attempt insert failures distinguish a duplicate attempt from an underlying storage failure', async () => {
  const exam = await f.services.exam.createExam(f.teacher, input({ status: 'PUBLISHED' }));
  const persistence = Object.create(f.repositories.exam);
  let failure = Object.assign(new Error('duplicate attempt'), { code: 11000 });
  persistence.startAttemptCreate = async () => { throw failure; };
  const service = new ExamService({ persistence, services: f.services });
  await rejects(() => service.startAttempt(f.student, exam._id), 409);
  failure = new Error('database unavailable');
  await assert.rejects(() => service.startAttempt(f.student, exam._id), error => error === failure);
  assert.equal(await f.models['exam-attempt'].countDocuments(), 0);
});

test('saving a draft after its deadline auto-submits existing answers and rejects the late edit', async () => {
  const s = f.services.exam;
  const exam = await s.createExam(f.teacher, input({ status: 'PUBLISHED' }));
  const attempt = await s.startAttempt(f.student, exam._id);
  await f.models['exam-attempt'].updateOne({ _id: attempt._id }, { expiresAt: new Date(Date.now() - 1000) });
  await rejects(() => s.saveDraft(f.student, attempt._id, []), 409);
  const stored = await f.models['exam-attempt'].findById(attempt._id);
  assert.equal(stored.status, 'SUBMITTED');
  assert.equal(stored.autoSubmitted, true);
  assert.equal(stored.submissionReason, 'TIMEOUT');
});
