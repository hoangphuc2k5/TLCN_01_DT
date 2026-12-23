const ApiError = require('../http/api-error.util');
const WEIGHTS = { ORAL: 1, QUIZ_15: 1, MIDTERM: 2, FINAL: 3 };
function parseGradeTarget(value) {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value) || ![1, 2].includes(value.semester) || !Object.hasOwn(WEIGHTS, value.type)) throw new ApiError(400, 'Cần chọn học kỳ và loại điểm hợp lệ');
  if (value.type === 'ORAL' && ![1, 2, 3].includes(value.oralSlot)) throw new ApiError(400, 'Cần chọn cột Miệng 1, 2 hoặc 3');
  return { semester: value.semester, type: value.type, ...(value.type === 'ORAL' ? { oralSlot: value.oralSlot } : {}) };
}
const linkedScore = score => !!(score.sourceSubmissionId || score.sourceExamId || score.sourceAttemptId);
function assignOralSlots(scores) {
  const reserved = new Set(scores.filter(item => item.type === 'ORAL' && item.oralSlot).map(item => item.oralSlot));
  for (const item of scores.filter(item => item.type === 'ORAL' && !item.oralSlot)) {
    const slot = [1, 2, 3].find(value => !reserved.has(value));
    if (slot) { item.oralSlot = slot; reserved.add(slot); }
  }
}
module.exports = { parseGradeTarget, linkedScore, assignOralSlots, WEIGHTS };
