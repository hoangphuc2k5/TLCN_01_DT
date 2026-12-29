import test from 'node:test';
import assert from 'node:assert/strict';
import { getAttendanceStatusInfo } from '../../src/features/attendance/attendance-status.js';

test('maps attendance records to their student-facing labels', () => {
  assert.deepEqual(getAttendanceStatusInfo('PRESENT'), { label: 'Có mặt', color: 'green' });
  assert.deepEqual(getAttendanceStatusInfo('LATE'), { label: 'Đi trễ', color: 'gold' });
  assert.deepEqual(getAttendanceStatusInfo('ABSENT_EXCUSED'), { label: 'Vắng có phép', color: 'orange' });
  assert.deepEqual(getAttendanceStatusInfo('ABSENT_UNEXCUSED'), { label: 'Vắng không phép', color: 'red' });
  assert.deepEqual(getAttendanceStatusInfo(undefined), { label: 'Chưa ghi nhận', color: 'default' });
});
