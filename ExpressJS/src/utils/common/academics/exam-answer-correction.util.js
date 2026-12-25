const { gradeAnswers, normalizeShortAnswer, validateExamQuestions, roundScore } = require('./exam-question.util');
const ApiError = require('../http/api-error.util');

function answerKey(question) {
  switch (question.type) {
    case 'MCQ': return { correctKey: question.correctKey };
    case 'MCQ_MULTI': return { correctKeys: [...(question.correctKeys || [])].sort() };
    case 'TRUE_FALSE_4': return { correctFlags: (question.statements || []).map(statement => statement.correctAnswer) };
    case 'SHORT_ANSWER': return { acceptedAnswers: [...(question.acceptedAnswers || [])] };
    default: return null;
  }
}

function correctQuestions(exam, requests) {
  if (!Array.isArray(requests) || requests.length > (exam.questions || []).length) throw new ApiError(400, 'Danh sách sửa đáp án không hợp lệ');
  const questions = new Map((exam.questions || []).map(question => [String(question._id), question]));
  const seen = new Set();
  const changes = [];
  for (const request of requests) {
    const id = String(request?.questionId || '');
    const question = questions.get(id);
    if (!question || seen.has(id)) throw new ApiError(400, 'Câu hỏi sửa đáp án bị trùng hoặc không thuộc đề');
    seen.add(id);
    const before = answerKey(question);
    if (!before) throw new ApiError(400, 'Câu tự luận được chấm thủ công');
    const field = Object.keys(before)[0];
    if (Object.keys(request).some(key => key !== 'questionId' && key !== field) || !Object.hasOwn(request, field)) {
      throw new ApiError(400, 'Chỉ được sửa đáp án theo đúng dạng câu hỏi');
    }
    const raw = request[field];
    if (field === 'correctFlags') {
      if (!Array.isArray(raw) || raw.length !== question.statements.length || raw.some(flag => typeof flag !== 'boolean')) throw new ApiError(400, 'Phải chọn Đúng hoặc Sai cho đủ từng ý');
      question.statements.forEach((statement, index) => { statement.correctAnswer = raw[index]; });
    } else if (field === 'correctKey') {
      if (typeof raw !== 'string') throw new ApiError(400, 'Đáp án trắc nghiệm không hợp lệ');
      question.correctKey = raw;
    } else {
      if (!Array.isArray(raw) || !raw.length || raw.some(value => typeof value !== 'string' || !value.trim())) throw new ApiError(400, 'Danh sách đáp án không hợp lệ');
      const values = raw.map(value => value.trim());
      const unique = field === 'acceptedAnswers' ? values.map(normalizeShortAnswer) : values;
      if (new Set(unique).size !== unique.length) throw new ApiError(400, 'Đáp án bị trùng');
      question[field] = values;
    }
    const validation = validateExamQuestions([question], exam.sections || []);
    if (validation) throw new ApiError(400, validation);
    const after = answerKey(question);
    if (JSON.stringify(before) !== JSON.stringify(after)) changes.push({ questionId: question._id, before, after });
  }
  return changes;
}

function regradeAnswers(exam, attempt) {
  const answers = (attempt.answers || []).map(answer => answer.toObject ? answer.toObject() : { ...answer });
  const originals = new Map(answers.map(answer => [String(answer.questionId), answer]));
  const essayIds = new Set((exam.questions || []).filter(question => question.type === 'ESSAY').map(question => String(question._id)));
  const graded = gradeAnswers(exam, answers).graded.map(answer => essayIds.has(String(answer.questionId)) ? originals.get(String(answer.questionId)) : answer);
  return {
    answers: graded,
    score: roundScore(graded.reduce((total, answer) => total + (answer.pointsAwarded || 0), 0)),
    pendingManualGrading: graded.filter(answer => essayIds.has(String(answer.questionId)) && String(answer.answerText || '').trim() && answer.isCorrect == null).length,
  };
}

module.exports = { correctQuestions, regradeAnswers };
