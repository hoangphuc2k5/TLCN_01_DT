const { test } = require('node:test');
const assert = require('node:assert/strict');
const questions = require('../../../utils/common/academics/exam-question.util');
const GradeStrategyService = require('../../../services/common/academics/grade-strategy.service');

test('exam section identifiers, labels and question types are validated before publication', () => {
  const section = { key: 'one', title: 'Section one', questionType: 'MCQ' };
  assert.equal(questions.validateExamSections(undefined), null);
  assert.equal(questions.validateExamSections([section]), null);
  for (const [input, expected] of [
    [{}, /danh sách/], [[null], /thiếu hoặc trùng/],
    [[{ ...section, key: '' }], /thiếu hoặc trùng/],
    [[section, section], /thiếu hoặc trùng/],
    [[{ ...section, title: ' ' }], /Tên phần thi/],
    [[{ ...section, questionType: 'UNKNOWN' }], /Loại câu hỏi/],
  ]) assert.match(questions.validateExamSections(input), expected);
});

test('invalid question payloads cannot reach scoring or publication', () => {
  const base = { type: 'MCQ', prompt: 'Two plus two?', points: 1, options: [{ key: 'A', text: '4' }, { key: 'B', text: '5' }], correctKey: 'A' };
  assert.match(questions.validateExamQuestions({}), /Danh sách/);
  for (const [patch, expected] of [
    [null, /dạng câu hỏi/], [{ type: 'UNKNOWN' }, /dạng câu hỏi/],
    [{ prompt: ' ' }, /nội dung/], [{ points: 0 }, /điểm/],
    [{ points: 11 }, /điểm/], [{ points: NaN }, /điểm/],
    [{ sectionKey: 'missing' }, /phần thi không tồn tại/],
    [{ options: [] }, /ít nhất 2/],
    [{ options: [{ key: 'A', text: '1' }, { key: 'A', text: '2' }] }, /thiếu hoặc trùng/],
    [{ options: [null, { key: 'B', text: '2' }] }, /thiếu hoặc trùng/],
    [{ options: [{ key: 'A', text: ' ' }, { key: 'B', text: '2' }] }, /thiếu hoặc trùng/],
    [{ correctKey: 'C' }, /đáp án đúng/],
    [{ type: 'MCQ_MULTI', correctKeys: [] }, /đáp án đúng hợp lệ/],
    [{ type: 'MCQ_MULTI', correctKeys: ['A', 'A'] }, /đáp án đúng hợp lệ/],
    [{ type: 'MCQ_MULTI', correctKeys: ['C'] }, /đáp án đúng hợp lệ/],
    [{ type: 'TRUE_FALSE_4', statements: [] }, /đủ 4 ý/],
    [{ type: 'TRUE_FALSE_4', statements: Array(4).fill({ text: 'Statement', correctAnswer: 'true' }) }, /đủ 4 ý/],
    [{ type: 'SHORT_ANSWER', acceptedAnswers: [' '] }, /đáp án được chấp nhận/],
  ]) assert.match(questions.validateExamQuestions([patch === null ? null : { ...base, ...patch }]), expected);
  for (const patch of [
    {}, { type: 'MCQ_MULTI', correctKeys: ['A', 'B'] },
    { type: 'TRUE_FALSE_4', statements: Array(4).fill({ text: 'Statement', correctAnswer: true }) },
    { type: 'SHORT_ANSWER', acceptedAnswers: [' Hà Nội '] }, { type: 'ESSAY' },
  ]) assert.equal(questions.validateExamQuestions([{ ...base, ...patch }]), null);
});

test('unknown answers earn no points and essays distinguish blank from pending manual grading', () => {
  assert.deepEqual(questions.gradeAnswers({}, [{ questionId: 'missing', answerText: 'text' }]), {
    score: 0, pendingManualGrading: 0, graded: [{ questionId: 'missing', answerText: 'text', isCorrect: null, pointsAwarded: 0 }],
  });
  const result = questions.gradeAnswers({ questions: [{ _id: 'essay', type: 'ESSAY', points: 2 }] }, [{ questionId: 'essay', answerText: '  ' }, { questionId: 'essay', answerText: 'A reasoned answer' }]);
  assert.equal(result.pendingManualGrading, 1);
  assert.equal(result.score, 0);
  assert.deepEqual(result.graded.map(answer => answer.isCorrect), [false, null]);
  assert.equal(questions.normalizeShortAnswer(null), '');
  assert.match(questions.validatePublishTotal({ template: 'THPT_2025' }), /tổng điểm/);
});

test('grading strategies cover empty, weighted, simple and classification boundaries', () => {
  const service = new GradeStrategyService({});
  const weighted = service.getGradeStrategy();
  const simple = service.getGradeStrategy('simple');
  assert.equal(service.getGradeStrategy('unknown'), weighted);
  assert.equal(weighted.calculateAverage(), null);
  assert.equal(simple.calculateAverage(), null);
  assert.equal(weighted.calculateAverage([{ score: 8, type: 'ORAL' }, { score: 6, type: 'FINAL' }]), 6.5);
  assert.equal(weighted.calculateAverage([{ score: 8, type: 'UNKNOWN' }, { score: 6, weight: 3 }]), 6.5);
  assert.equal(weighted.calculateAverage([{ score: 1, weight: 1 }, { score: 1, weight: -1 }]), null);
  assert.equal(simple.calculateAverage([{ score: 8 }, { score: 9 }, { score: 9 }]), 8.67);
  for (const strategy of [weighted, simple]) {
    for (const [value, expected] of [[null, null], [8, 'Giỏi'], [6.5, 'Khá'], [5, 'Trung bình'], [4.99, 'Yếu']]) assert.equal(strategy.classify(value), expected);
  }
  const abstract = Object.getPrototypeOf(Object.getPrototypeOf(weighted));
  assert.throws(() => abstract.calculateAverage(), /Not implemented/);
  assert.throws(() => abstract.classify(8), /Not implemented/);
});
