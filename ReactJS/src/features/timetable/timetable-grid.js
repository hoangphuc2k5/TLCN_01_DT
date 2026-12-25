export const weekdays = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'];
export const scheduleKinds = { REGULAR: ['Theo TKB', 'blue'], CANCELLED: ['Nghỉ dạy', 'red'], MAKEUP: ['Dạy bù', 'green'] };
export const entityId = value => value?._id ?? value;
export const slotKey = slot => `${slot.dayOfWeek}:${slot.period}`;
export const lessonKey = slot => `${entityId(slot.subjectId)}:${entityId(slot.teacherId)}`;
export const subjectColor = id => [...String(id ?? '')].reduce((n, value) => (n * 31 + value.charCodeAt(0)) % 360, 0);

export function moveSlot(slots, from, to) {
  const source = slots.find(slot => slotKey(slot) === slotKey(from));
  const target = slots.find(slot => slotKey(slot) === slotKey(to));
  if (!source || source.locked || target?.locked || source === target) return slots;
  return slots.map(slot => {
    if (slot === source) return { ...slot, dayOfWeek: to.dayOfWeek, period: to.period };
    if (slot === target) return { ...slot, dayOfWeek: from.dayOfWeek, period: from.period };
    return slot;
  });
}

export function timetableConflicts(slots, peers) {
  const conflicts = new Map();
  const roomKey = room => room?.trim().normalize('NFC').toLocaleLowerCase('vi');
  for (const slot of slots) {
    const key = slotKey(slot);
    for (const other of peers) {
      if (slotKey(other) !== key) continue;
      if (entityId(other.teacherId) === entityId(slot.teacherId)) conflicts.set(key, 'Trùng lịch giáo viên');
      else if (roomKey(slot.room) && roomKey(slot.room) === roomKey(other.room)) conflicts.set(key, 'Trùng phòng học');
    }
  }
  return conflicts;
}
