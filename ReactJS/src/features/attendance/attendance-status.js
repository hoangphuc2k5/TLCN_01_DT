const statuses = {
  PRESENT: { label: 'Có mặt', color: 'green' },
  LATE: { label: 'Đi trễ', color: 'gold' },
  ABSENT_EXCUSED: { label: 'Vắng có phép', color: 'orange' },
  ABSENT_UNEXCUSED: { label: 'Vắng không phép', color: 'red' },
};

export function getAttendanceStatusInfo(status) {
  return statuses[status] || { label: 'Chưa ghi nhận', color: 'default' };
}
