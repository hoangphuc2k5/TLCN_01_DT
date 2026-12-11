const id = value => String(value?._id ?? value);
const lessonKey = slot => `${id(slot.subjectId)}:${id(slot.teacherId)}`;
const timeKey = slot => `${slot.dayOfWeek}:${slot.period}`;

function checkPlan(plan, slots, requireComplete) {
  const remaining = new Map(plan.lessons.map(lesson => [lessonKey(lesson), lesson.count]));
  const rooms = new Map(plan.lessons.map(lesson => [lessonKey(lesson), lesson.room || '']));
  for (const slot of slots) {
    const key = lessonKey(slot);
    if (!plan.days.includes(slot.dayOfWeek) || slot.period > plan.periods) {
      return `Thứ ${slot.dayOfWeek + 1}, tiết ${slot.period} nằm ngoài khung giờ đã cấu hình`;
    }
    if (!(remaining.get(key) > 0)) return 'Tiết học vượt định mức hoặc không đúng phân công trong cấu hình';
    if (rooms.get(key) && rooms.get(key).toLocaleLowerCase('vi') !== (slot.room || '').toLocaleLowerCase('vi')) {
      return 'Phòng của tiết học khác phòng đã cấu hình';
    }
    remaining.set(key, remaining.get(key) - 1);
  }
  if (requireComplete && [...remaining.values()].some(Boolean)) return 'Chưa đủ số tiết theo cấu hình';
  return null;
}

function timetableScore(slots) {
  const days = Map.groupBy(slots, slot => slot.dayOfWeek);
  let score = 0;
  for (const lessons of days.values()) {
    const periods = lessons.map(slot => slot.period);
    const subjects = Map.groupBy(lessons, slot => id(slot.subjectId));
    score += 2 * lessons.length ** 2;
    score += 4 * (Math.max(...periods) - Math.min(...periods) + 1 - periods.length);
    for (const repeats of subjects.values()) score += 3 * (repeats.length - 1) ** 2;
  }
  return score;
}

function generateTimetable(plan, locked, conflictFor, random = Math.random) {
  const times = plan.days.flatMap(dayOfWeek =>
    Array.from({ length: plan.periods }, (_, i) => ({ dayOfWeek, period: i + 1 })));
  const lockedTimes = new Set(locked.map(timeKey));
  const options = plan.lessons.map(lesson => {
    const reasons = new Set();
    const { count, ...fields } = lesson;
    const candidates = times.flatMap(time => {
      if (lockedTimes.has(timeKey(time))) {
        reasons.add('Tiết đã khóa');
        return [];
      }
      const slot = { ...fields, ...time };
      const conflict = conflictFor(slot);
      if (conflict) reasons.add(conflict);
      return conflict ? [] : [slot];
    });
    return { lesson, reasons, candidates, count: count - locked.filter(slot => lessonKey(slot) === lessonKey(lesson)).length };
  });
  const tasks = options.flatMap(option => Array.from({ length: option.count }, () => option));
  let best = locked;
  let bestScore = timetableScore(locked);
  for (let attempt = 0; attempt < 48; attempt += 1) {
    const slots = [...locked];
    const occupied = new Set(lockedTimes);
    const queue = tasks.map(option => ({ option, priority: option.candidates.length + 4 * random() }))
      .sort((a, b) => a.priority - b.priority);
    for (const { option } of queue) {
      if (occupied.size === times.length) break;
      let choice;
      let lowest = Infinity;
      for (const candidate of option.candidates) {
        if (occupied.has(timeKey(candidate))) continue;
        const score = timetableScore([...slots, candidate]) + 7 * random();
        if (score < lowest) {
          lowest = score;
          choice = candidate;
        }
      }
      if (!choice) continue;
      slots.push(choice);
      occupied.add(timeKey(choice));
    }
    const score = timetableScore(slots);
    if (slots.length > best.length || (slots.length === best.length && score < bestScore)) {
      best = slots;
      bestScore = score;
    }
  }
  // Maximum bipartite matching fills any gaps left by the randomized scoring passes.
  // A teaching slot in this class can hold one lesson, and external conflicts
  // have already been removed from each lesson's candidate list.
  if (best.length < tasks.length + locked.length) {
    const matching = new Map();
    const augment = (option, visited) => {
      for (const candidate of option.candidates) {
        const key = timeKey(candidate);
        if (visited.has(key)) continue;
        visited.add(key);
        const previous = matching.get(key);
        if (!previous || augment(previous.option, visited)) {
          matching.set(key, { option, candidate });
          return true;
        }
      }
      return false;
    };
    const pending = [...tasks].sort((a, b) => a.candidates.length - b.candidates.length);
    for (const option of pending) {
      if (matching.size + locked.length === times.length) break;
      augment(option, new Set());
    }
    if (matching.size + locked.length > best.length) {
      best = [...locked, ...Array.from(matching.values(), entry => entry.candidate)];
    }
  }
  const missing = options.flatMap(({ lesson, count, candidates, reasons }) => {
    const unplaced = lesson.count - best.filter(slot => lessonKey(slot) === lessonKey(lesson)).length;
    if (!unplaced) return [];
    if (candidates.length >= count) reasons.add('Các môn trong lớp cạnh tranh cùng khung tiết; hãy mở rộng khung giờ');
    return [{ subjectId: lesson.subjectId, teacherId: lesson.teacherId, count: unplaced, reasons: [...reasons] }];
  });
  return { slots: [...best].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.period - b.period), missing };
}

module.exports = { checkPlan, generateTimetable, lessonKey, timeKey };
