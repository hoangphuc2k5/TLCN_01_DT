const ABSENT_STATUSES = new Set(['ABSENT_EXCUSED', 'ABSENT_UNEXCUSED']);

export function summarizeAttendanceRecords(records = []) {
  if (!records.length) return { label: 'Chưa ghi nhận', color: 'default' };

  const statuses = records.map(record => record.status);
  if (statuses.some(status => ABSENT_STATUSES.has(status))) {
    return { label: 'Có học sinh vắng', color: 'red' };
  }
  if (statuses.some(status => status === 'LATE')) {
    return { label: 'Có học sinh đi trễ', color: 'gold' };
  }
  if (statuses.every(status => status === 'PRESENT')) {
    return { label: 'Có mặt', color: 'green' };
  }

  return { label: 'Đã ghi nhận', color: 'blue' };
}

export function getAttendanceNoteRows(records = []) {
  return records.filter(record => typeof record.note === 'string' && record.note.trim());
}
