export function parseHomeworkScore(input) {
  const value = String(input ?? '').trim().replace(',', '.');
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
}

export function homeworkSubmissionError(homework, now = Date.now()) {
  if (!homework) return 'Không tìm thấy bài tập';
  if (homework.submission?.status === 'GRADED') return 'Bài đã được chấm, không thể nộp lại';
  if (homework.status === 'CLOSED') return 'Bài tập đã đóng, không nhận bài mới';
  if (homework.status !== 'PUBLISHED' || now < Date.parse(homework.availableFrom)) return 'Bài tập chưa đến thời gian mở';
  const deadline = homework.allowLate && homework.lateUntil ? homework.lateUntil : homework.dueAt;
  if (now > Date.parse(deadline)) return 'Đã quá hạn nộp bài';
  return '';
}
