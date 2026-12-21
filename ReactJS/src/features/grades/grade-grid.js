export const GRADE_COLUMNS = [
  { key: 'oral1', label: 'Miệng 1', type: 'ORAL', weight: 1, oralSlot: 1 },
  { key: 'oral2', label: 'Miệng 2', type: 'ORAL', weight: 1, oralSlot: 2 },
  { key: 'oral3', label: 'Miệng 3', type: 'ORAL', weight: 1, oralSlot: 3 },
  { key: 'quiz', label: '15 phút', type: 'QUIZ_15', weight: 1 },
  { key: 'midterm', label: 'Giữa kỳ', type: 'MIDTERM', weight: 2 },
  { key: 'final', label: 'Cuối kỳ', type: 'FINAL', weight: 3 },
];
export const scoreNumber = value => {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!text) return null;
  if (!/^\d{1,2}(\.\d+)?$/.test(text)) return NaN;
  const number = Number(text);
  return number >= 0 && number <= 10 ? number : NaN;
};
export const cellError = value => Number.isNaN(scoreNumber(value)) ? 'Nhập số từ 0 đến 10' : '';
export const isLinkedScore = item => !!(item?.sourceSubmissionId || item?.sourceExamId || item?.sourceAttemptId);
export const lockedGradeCell = (row, key) => isLinkedScore(row.originals[key]);
export const otherScores = row => {
  const mapped = new Set(Object.values(row.originals));
  return [...row.extra, ...row.linked.filter(item => !mapped.has(item))];
};
export function createGridRow(student, grade) {
  const manual = (grade?.scores || []).filter(item => !isLinkedScore(item) || item.targeted);
  const consumed = new Set();
  const originals = {};
  const values = {};
  for (const column of GRADE_COLUMNS) {
    const explicit = column.oralSlot ? manual.findIndex((item, i) => item.type === 'ORAL' && item.oralSlot === column.oralSlot && !consumed.has(i)) : -1;
    const index = explicit >= 0 ? explicit : manual.findIndex((item, i) => item.type === column.type && !consumed.has(i) && (!column.oralSlot || item.oralSlot == null));
    const original = index < 0 ? null : manual[index];
    if (original) consumed.add(index);
    originals[column.key] = original;
    values[column.key] = original ? String(original.score).replace('.', ',') : '';
  }
  return {
    student, grade, originals, values, initial: { ...values },
    extra: manual.filter((item, i) => !consumed.has(i) && !isLinkedScore(item)),
    linked: (grade?.scores || []).filter(isLinkedScore),
    error: '', saved: false,
  };
}
export function manualScores(row) {
  return [
    ...GRADE_COLUMNS.flatMap(column => {
      if (lockedGradeCell(row, column.key)) return [];
      const score = scoreNumber(row.values[column.key]);
      return score == null ? [] : [{ ...(row.originals[column.key] || { type: column.type, weight: column.weight }), ...(column.oralSlot ? { oralSlot: column.oralSlot } : {}), score }];
    }),
    ...row.extra,
  ];
}
export const isDirty = row => GRADE_COLUMNS.some(({ key }) => {
  const a = scoreNumber(row.values[key]), b = scoreNumber(row.initial[key]);
  return Number.isNaN(a) || a !== b;
});
export function previewAverage(row) {
  if (GRADE_COLUMNS.some(({ key }) => cellError(row.values[key]))) return null;
  const scores = [...manualScores(row), ...row.linked];
  const sum = scores.reduce((total, item) => total + item.score * (item.weight || GRADE_COLUMNS.find(c => c.type === item.type)?.weight || 1), 0);
  const weights = scores.reduce((total, item) => total + (item.weight || GRADE_COLUMNS.find(c => c.type === item.type)?.weight || 1), 0);
  return weights ? Math.round(sum / weights * 100) / 100 : null;
}
export function pasteGradeCells(rows, rowIndex, columnIndex, text) {
  const matrix = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(line => line.split('\t'));
  if (rowIndex + matrix.length > rows.length || matrix.some(line => columnIndex + line.length > GRADE_COLUMNS.length)) {
    throw new Error('Vùng dán vượt quá số học sinh hoặc 6 cột điểm. Chỉ sao chép vùng điểm cần nhập.');
  }
  if (matrix.some(line => line.some(value => cellError(value)))) throw new Error('Vùng dán có điểm không hợp lệ. Chỉ nhập số từ 0 đến 10 hoặc để trống.');
  if (matrix.some((line, i) => line.some((_value, j) => lockedGradeCell(rows[rowIndex + i], GRADE_COLUMNS[columnIndex + j].key)))) throw new Error('Vùng dán có điểm đã đồng bộ từ bài làm. Hãy sửa điểm tại bài làm gốc.');
  return rows.map((row, i) => {
    const line = matrix[i - rowIndex];
    if (!line) return row;
    const values = { ...row.values };
    line.forEach((value, j) => { values[GRADE_COLUMNS[columnIndex + j].key] = value.trim(); });
    return { ...row, values, error: '', saved: false };
  });
}
