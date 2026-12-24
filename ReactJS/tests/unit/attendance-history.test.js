import test from 'node:test';
import assert from 'node:assert/strict';
import { getAttendanceNoteRows, summarizeAttendanceRecords } from '../../src/features/attendance/attendance-history.js';

test('summarizes an attendance session without showing a student count', () => {
  assert.deepEqual(summarizeAttendanceRecords([]), { label: 'Chưa ghi nhận', color: 'default' });
  assert.deepEqual(summarizeAttendanceRecords([{ status: 'PRESENT' }, { status: 'PRESENT' }]), { label: 'Có mặt', color: 'green' });
  assert.deepEqual(summarizeAttendanceRecords([{ status: 'PRESENT' }, { status: 'LATE' }]), { label: 'Có học sinh đi trễ', color: 'gold' });
  assert.deepEqual(summarizeAttendanceRecords([{ status: 'PRESENT' }, { status: 'ABSENT_EXCUSED' }]), { label: 'Có học sinh vắng', color: 'red' });
});

test('keeps only non-empty student notes in the expanded attendance view', () => {
  const withNote = { studentId: 'student-1', note: 'Xin phép đến muộn' };
  assert.deepEqual(getAttendanceNoteRows([
    withNote,
    { studentId: 'student-2', note: '   ' },
    { studentId: 'student-3', note: null },
  ]), [withNote]);
});
