function createTeachingScheduleService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../../utils/common/http/api-error.util");
  const { ROLES } = require("../../../config/constants/roles.config");
  const { objectId } = dependencies.services["data-scope"];
  const scopeFor = dependencies.services["timetable-scope"];
  const dates = dependencies.services["schedule-dates"];
  const same = (a, b) => String(a?._id || a) === String(b?._id || b);
  const approved = { status: 'APPROVED' };
  const populate = [{ path: 'classId', select: 'name room' }, { path: 'academicYearId', select: 'name startDate endDate' }, { path: 'slots.subjectId', select: 'name' }, { path: 'slots.teacherId', select: 'name' }];
  const roomKey = value => dates.room(value).toLocaleLowerCase('vi');
  const overlaps = (a, b) => same(a.classId, b.classId) || same(a.teacherId, b.teacherId) ||
    (!!roomKey(a.room) && roomKey(a.room) === roomKey(b.room));
  const absenceFor = (leaves, teacherId, date, period) => leaves.find(l => same(l.requesterId, teacherId)
    && dates.inRange(date, l.fromDate, l.toDate)
    && (l.absenceScope !== 'PERIODS' || (l.absenceSlots || []).some(s => s.date === date && s.period === period)));
  
  const idOf = value => String(value?._id || value);
  const indexAbsences = (leaves) => {
    const byTeacher = new Map();
    for (const leave of leaves) {
      const key = idOf(leave.requesterId);
      const list = byTeacher.get(key) || [];
      list.push(leave);
      byTeacher.set(key, list);
    }
    return byTeacher;
  };
  const findAbsence = (byTeacher, teacherId, date, period) => {
    const list = byTeacher.get(idOf(teacherId));
    if (!list) return undefined;
    return absenceFor(list, teacherId, date, period);
  };
  const groupSlotsByDay = (slots) => {
    const map = new Map();
    for (const slot of slots) {
      const list = map.get(slot.dayOfWeek) || [];
      list.push(slot);
      map.set(slot.dayOfWeek, list);
    }
    return map;
  };

  // Projection contains schedule details only: never expose the reason or review note.
  const project = (tables, leaves, makeups, days) => {
    const rows = [];
    const absByTeacher = indexAbsences(leaves);
    const dayMeta = days.map(date => ({ date, weekday: dates.weekday(date) }));
    for (const table of tables) {
      if (!table.academicYearId?.startDate) continue;
      const effFrom = table.effectiveFrom ? dates.dateKey(table.effectiveFrom) : null;
      const effTo = table.effectiveTo ? dates.dateKey(table.effectiveTo) : null;
      const slotsByDay = groupSlotsByDay(table.slots);
      for (const { date, weekday } of dayMeta) {
        if (!dates.inRange(date, table.academicYearId.startDate, table.academicYearId.endDate)) continue;
        if (effFrom && date < effFrom) continue;
        if (effTo && date > effTo) continue;
        const daySlots = slotsByDay.get(weekday);
        if (!daySlots) continue;
        for (const slot of daySlots) {
          const absence = findAbsence(absByTeacher, slot.teacherId, date, slot.period);
          rows.push({ ...slot, date, classId: table.classId, academicYearId: table.academicYearId,
            timetableId: table._id, key: `${table._id}:${date}:${slot.period}`,
            kind: absence ? 'CANCELLED' : 'REGULAR', absenceId: absence?._id });
        }
      }
    }
    for (const leave of makeups) {
      if (leave.makeup.date < days[0] || leave.makeup.date > days.at(-1)) continue;
      rows.push({ ...leave.makeup, key: String(leave._id), leaveId: leave._id, kind: 'MAKEUP' });
    }
    return rows.sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period || a.key.localeCompare(b.key));
  };

  const prepareAbsence = async (actor, input, session = null) => {
    dates.daysBetween(input.fromDate, input.toDate, 366);
    if (input.fromDate < dates.dateKey(new Date())) throw new ApiError(400, 'Không thể xin nghỉ dạy vào ngày đã qua');
    const scope = input.absenceScope ?? 'DAY';
    if (!['DAY', 'PERIODS'].includes(scope)) throw new ApiError(400, 'Phạm vi nghỉ không hợp lệ');
    if (scope === 'DAY') {
      if (input.absenceSlots?.length) throw new ApiError(400, 'Đơn nghỉ cả ngày không được chứa tiết riêng');
      return { absenceScope: scope };
    }
    if (actor.role && ![ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(actor.role)) throw new ApiError(403, 'Chỉ giáo viên được xin nghỉ theo tiết');
    if (!Array.isArray(input.absenceSlots) || !input.absenceSlots.length || input.absenceSlots.length > 100) throw new ApiError(400, 'Chọn từ 1 đến 100 tiết nghỉ');
    const slots = [], seen = new Set();
    for (const selection of input.absenceSlots) {
      if (!selection || typeof selection !== 'object' || Array.isArray(selection)) throw new ApiError(400, 'Tiết nghỉ không hợp lệ');
      const date = dates.parseDate(selection.date), period = dates.period(selection.period);
      if (date < input.fromDate || date > input.toDate) throw new ApiError(400, 'Tiết nghỉ phải nằm trong khoảng ngày của đơn');
      const table = await persistence.tableFindOne({ _id: objectId(selection.timetableId, 'timetableId'), schoolId: actor.schoolId, ...approved }, session);
      const slot = table?.slots.find(s => s.dayOfWeek === dates.weekday(date) && s.period === period && same(s.teacherId, actor._id));
      const year = table && await persistence.yearFindOne({ _id: table.academicYearId, schoolId: actor.schoolId }, session);
      if (!slot || !year || !dates.inRange(date, year.startDate, year.endDate)
        || (table.effectiveFrom && date < dates.dateKey(table.effectiveFrom)) || (table.effectiveTo && date > dates.dateKey(table.effectiveTo))) {
        throw new ApiError(409, 'Tiết nghỉ không còn thuộc lịch dạy đã duyệt của bạn');
      }
      if (!await persistence.prepareMakeupExists({ schoolId: actor.schoolId, teacherId: actor._id, classId: table.classId, subjectId: slot.subjectId, academicYearId: table.academicYearId }, session)
        || !await persistence.prepareMakeupExists2({ _id: actor._id, schoolId: actor.schoolId, status: 'ACTIVE', role: { $in: [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER] } }, session)) throw new ApiError(403, 'Bạn không còn được phân công tiết này');
      const key = `${date}:${period}`;
      if (seen.has(key)) throw new ApiError(400, 'Tiết nghỉ bị trùng');
      seen.add(key);
      slots.push({ timetableId: table._id, classId: table.classId, subjectId: slot.subjectId, academicYearId: table.academicYearId, date, period });
    }
    return { absenceScope: scope, absenceSlots: slots };
  };
  
  const schedule = async (actor, query) => {
    const days = dates.daysBetween(query.fromDate, query.toDate);
    const scoped = await scopeFor(actor, query);
    const scope = scoped.filter || scoped;
    const teacherRoles = [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER];
    const teacherId = scoped.teacherId || (query.teacherId
      ? objectId(query.teacherId, 'teacherId')
      : teacherRoles.includes(actor.role) ? objectId(actor._id, 'teacherId') : null);
    const tableScope = [scope, approved];
    if (teacherId) tableScope.push({ 'slots.teacherId': teacherId });
    const tables = await persistence.tablesFind({ $and: tableScope }, populate);
    if (teacherId) {
      for (const table of tables) table.slots = table.slots.filter(slot => same(slot.teacherId, teacherId));
    }
    // Reuse class/tenant scope for exceptions, even if a weekly table is currently a draft.
    const remap = value => {
      if (Array.isArray(value)) return value.map(remap);
      if (!value || value.constructor !== Object) return value;
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [
        ['classId', 'academicYearId'].includes(key) ? `makeup.${key}` : key, remap(child),
      ]));
    };
    const makeupScope = remap(scope.$and || [scope]);
    if (teacherId) makeupScope.push({ 'makeup.teacherId': teacherId });
    const makeups = await persistence.makeupsFind({
      $and: [...makeupScope, { $or: [
        { 'makeup.date': { $gte: days[0], $lte: days.at(-1) } },
        { 'makeup.originalDate': { $gte: days[0], $lte: days.at(-1) } },
      ] }],
      ...approved,
      type: 'MAKEUP_CLASS',
    }, ['classId', 'subjectId', 'teacherId', 'academicYearId'].map(field => ({ path: `makeup.${field}`, select: field === 'classId' ? 'name room' : 'name' })));
    const schoolIds = [...new Set(tables.map(t => String(t.schoolId)))];
    const absences = await persistence.absencesFind({ schoolId: { $in: schoolIds }, ...approved, type: 'TEACHER_ABSENCE', ...(teacherId ? { requesterId: teacherId } : {}),
      fromDate: { $lt: new Date(Date.parse(days.at(-1)) + dates.DAY) }, toDate: { $gte: new Date(days[0]) } });
    const rows = project(tables, absences, makeups, days);
    const visibleMakeupIds = rows.filter(row => row.kind === 'MAKEUP').map(row => row.leaveId);
    const pendingChanges = visibleMakeupIds.length ? await persistence.makeupsFind({ schoolId: { $in: schoolIds },
      type: 'MAKEUP_CLASS', status: 'PENDING', replacesLeaveId: { $in: visibleMakeupIds } }) : [];
    for (const row of rows) {
      if (row.kind === 'MAKEUP' && pendingChanges.some(change => String(change.replacesLeaveId) === String(row.leaveId))) {
        row.reschedulePending = true;
      }
      if (row.kind !== 'CANCELLED') continue;
      const linked = makeups.find(leave => String(leave.makeup?.timetableId) === String(row.timetableId)
        && leave.makeup?.originalDate === row.date && leave.makeup?.originalPeriod === row.period);
      if (linked) {
        row.makeupLeaveId = linked._id;
        row.makeupDate = linked.makeup.date;
        row.makeupPeriod = linked.makeup.period;
      }
    }
    return rows;
  };

  const schoolRoomList = async schoolId => {
    const [classRooms, tables, makeupRooms] = await Promise.all([
      persistence.classRoomsFind({ schoolId }),
      persistence.timetableRoomsFind({ schoolId }),
      persistence.approvedMakeupRoomsFind({ schoolId, ...approved, type: 'MAKEUP_CLASS' }),
    ]);
    const rooms = [...classRooms, ...tables.flatMap(table => table.slots.map(slot => slot.room)), ...makeupRooms]
      .filter(room => typeof room === 'string' && room.trim())
      .map(room => room.trim().normalize('NFC'));
    return [...new Map(rooms.map(room => [room.toLocaleLowerCase('vi'), room])).values()]
      .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  };
  
  const prepareMakeup = async (actor, input, session = null) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(400, 'Cần chọn tiết nghỉ và lịch dạy bù cụ thể');
    const originalDate = dates.parseDate(input.originalDate), date = dates.parseDate(input.date);
    const originalPeriod = dates.period(input.originalPeriod), period = dates.period(input.period);
    if (date < dates.dateKey(new Date())) throw new ApiError(400, 'Ngày dạy bù không thể ở quá khứ');
    if (date <= originalDate) throw new ApiError(400, 'Ngày dạy bù phải sau ngày nghỉ');
    const absence = await persistence.absenceFindOne({ _id: objectId(input.absenceId, 'absenceId'), schoolId: actor.schoolId,
      requesterId: actor._id, type: 'TEACHER_ABSENCE', ...approved }, session);
    if (!absence || !absenceFor([absence], actor._id, originalDate, originalPeriod)) throw new ApiError(409, 'Tiết gốc phải thuộc đơn nghỉ dạy đã duyệt của bạn');
    const table = await persistence.tableFindOne({ _id: objectId(input.timetableId, 'timetableId'), schoolId: actor.schoolId, ...approved }, session);
    const slot = table?.slots.find(s => s.dayOfWeek === dates.weekday(originalDate) && s.period === originalPeriod && same(s.teacherId, actor._id));
    if (!slot || (table.effectiveFrom && originalDate < dates.dateKey(table.effectiveFrom)) || (table.effectiveTo && originalDate > dates.dateKey(table.effectiveTo))) throw new ApiError(409, 'Không tìm thấy tiết dạy của bạn trong TKB đã duyệt');
    if (absence.absenceScope === 'PERIODS') {
      const source = absence.absenceSlots.find(s => s.date === originalDate && s.period === originalPeriod);
      if (!same(source.timetableId, table._id) || !same(source.classId, table.classId)
        || !same(source.subjectId, slot.subjectId) || !same(source.academicYearId, table.academicYearId)) throw new ApiError(409, 'Tiết nghỉ đã thay đổi; cần kiểm tra lại đơn gốc');
    }
    const year = await persistence.yearFindOne({ _id: table.academicYearId, schoolId: actor.schoolId }, session);
    if (!year || !dates.inRange(originalDate, year.startDate, year.endDate) || !dates.inRange(date, year.startDate, year.endDate)) throw new ApiError(400, 'Tiết nghỉ và tiết bù phải trong cùng năm học');
    if (!await persistence.prepareMakeupExists({ schoolId: actor.schoolId, teacherId: actor._id, classId: table.classId,
      subjectId: slot.subjectId, academicYearId: table.academicYearId }, session)) throw new ApiError(403, 'Bạn không còn được phân công môn/lớp này');
    if (!await persistence.prepareMakeupExists2({ _id: actor._id, schoolId: actor.schoolId, status: 'ACTIVE', role: { $in: [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER] } }, session)) throw new ApiError(403, 'Giáo viên không còn hoạt động trong trường');
    const classroom = !input.room && !slot.room
      ? await persistence.classRoomFindOne({ _id: table.classId, schoolId: actor.schoolId }, session)
      : null;
    const room = dates.room(input.room || slot.room || classroom?.room);
    const roomList = await schoolRoomList(actor.schoolId);
    if (room && !roomList.some(value => roomKey(value) === roomKey(room))) throw new ApiError(400, 'Phòng không có trong danh sách phòng của trường');
    return { absenceId: absence._id, timetableId: table._id, classId: table.classId, academicYearId: table.academicYearId,
      subjectId: slot.subjectId, teacherId: actor._id, originalDate, originalPeriod, date, period, room };
  };
  
  const makeupChoices = async (schoolId, m, session = null, excludeLeaveId = null) => {
    const previous = await persistence.previousExists({ schoolId, ...approved, type: 'MAKEUP_CLASS',
      ...(excludeLeaveId ? { _id: { $ne: excludeLeaveId } } : {}),
      'makeup.timetableId': m.timetableId, 'makeup.originalDate': m.originalDate, 'makeup.originalPeriod': m.originalPeriod }, session);
    const absences = await persistence.absencesFind2({ schoolId, ...approved, type: 'TEACHER_ABSENCE',
      fromDate: { $lt: new Date(Date.parse(m.date) + dates.DAY) }, toDate: { $gte: new Date(m.date) } }, session);
    const tables = await persistence.tablesFind2({ schoolId, ...approved }, session);
    const makeups = (await persistence.makeupsFind2({ schoolId, ...approved, type: 'MAKEUP_CLASS', 'makeup.date': m.date }, session))
      .filter(leave => !excludeLeaveId || String(leave._id) !== String(excludeLeaveId));
    const occupied = project(tables, absences, makeups, [m.date]);
    return Array.from({ length: 10 }, (_, index) => {
      const period = index + 1, reasons = new Set();
      if (previous) reasons.add('Tiết nghỉ này đã có lịch dạy bù');
      if (absenceFor(absences, m.teacherId, m.date, period)) reasons.add('Giáo viên đã xin nghỉ vào tiết này');
      for (const row of occupied.filter(r => r.kind !== 'CANCELLED' && r.period === period)) {
        if (same(row.teacherId, m.teacherId)) reasons.add('Giáo viên đã có lịch dạy');
        if (same(row.classId, m.classId)) reasons.add('Lớp đã có lịch học');
        if (roomKey(m.room) && roomKey(row.room) === roomKey(m.room)) reasons.add('Phòng đã được sử dụng');
      }
      return { period, available: reasons.size === 0, reasons: [...reasons] };
    });
  };
  const makeupAvailability = async (actor, input) => {
    if (![ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(actor.role)) throw new ApiError(403, 'Chỉ giáo viên được chọn lịch dạy bù');
    let excludeLeaveId = null;
    if (input.rescheduleLeaveId) {
      const existing = await persistence.absenceFindOne({ _id: objectId(input.rescheduleLeaveId), schoolId: actor.schoolId,
        requesterId: actor._id, type: 'MAKEUP_CLASS', status: 'APPROVED' });
      if (!existing) throw new ApiError(404, 'Không tìm thấy lịch bù đang được duyệt của bạn');
      excludeLeaveId = existing._id;
    }
    const m = await prepareMakeup(actor, { ...input, period: 1 });
    return makeupChoices(actor.schoolId, m, null, excludeLeaveId);
  };
  const makeupRooms = async actor => {
    if (![ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(actor.role)) throw new ApiError(403, 'Chỉ giáo viên được chọn phòng dạy bù');
    return schoolRoomList(actor.schoolId);
  };
  const validateMakeup = async (leave, session = null, excludeLeaveId = null) => {
    const m = await prepareMakeup({ _id: leave.requesterId, schoolId: leave.schoolId }, leave.makeup, session);
    for (const field of ['classId', 'academicYearId', 'subjectId', 'teacherId']) {
      if (!same(m[field], leave.makeup[field])) throw new ApiError(409, 'Tiết gốc đã thay đổi; vui lòng gửi lại đơn');
    }
    const choice = (await makeupChoices(leave.schoolId, m, session, excludeLeaveId)).find(c => c.period === m.period);
    if (!choice.available) throw new ApiError(409, choice.reasons.join('; '));
    return m;
  };
  
  const validateAbsence = async (leave, session) => {
    const input = { fromDate: dates.dateKey(leave.fromDate), toDate: dates.dateKey(leave.toDate), absenceScope: leave.absenceScope, absenceSlots: leave.absenceSlots };
    const checked = await prepareAbsence({ _id: leave.requesterId, schoolId: leave.schoolId }, input, session);
    if (checked.absenceScope === 'PERIODS') {
      for (let i = 0; i < checked.absenceSlots.length; i += 1) {
        if (['classId', 'subjectId', 'academicYearId'].some(field => !same(checked.absenceSlots[i][field], leave.absenceSlots[i][field]))) throw new ApiError(409, 'Tiết nghỉ đã thay đổi; vui lòng gửi lại đơn');
      }
      const prior = await persistence.absencesFind2({ schoolId: leave.schoolId, requesterId: leave.requesterId, ...approved, type: 'TEACHER_ABSENCE', fromDate: { $lte: leave.toDate }, toDate: { $gte: leave.fromDate } }, session);
      if (checked.absenceSlots.some(s => absenceFor(prior, leave.requesterId, s.date, s.period))) throw new ApiError(409, 'Tiết này đã có đơn nghỉ được duyệt');
    }
    const makeups = await persistence.makeupsFind2({ schoolId: leave.schoolId, requesterId: leave.requesterId, ...approved, type: 'MAKEUP_CLASS',
      'makeup.date': { $gte: input.fromDate, $lte: input.toDate } }, session);
    if (makeups.some(l => absenceFor([leave], leave.requesterId, l.makeup.date, l.makeup.period))) throw new ApiError(409, 'Khoảng nghỉ chứa lịch dạy bù đã duyệt; cần xử lý lịch bù trước');
  };
  
  const weeklyConflicts = async (table, session, includeDrafts = false) => {
    const year = await persistence.yearFindOne2({ _id: table.academicYearId, schoolId: table.schoolId }, session);
    if (!year) throw new ApiError(409, 'Năm học không còn thuộc trường');
    const peers = await persistence.peersFind({
      schoolId: table.schoolId,
      ...(table._id ? { _id: { $ne: table._id } } : {}),
      ...(includeDrafts ? {} : approved),
    }, session);
    const relevant = peers.filter(peer => peer.academicYearId &&
      peer.academicYearId.startDate <= year.endDate && peer.academicYearId.endDate >= year.startDate);
    const peerSlots = Map.groupBy(relevant.flatMap(peer =>
      peer.slots.map(slot => ({ ...slot, classId: peer.classId, _roomKey: roomKey(slot.room), _teacherKey: idOf(slot.teacherId) }))),
    slot => `${slot.dayOfWeek}:${slot.period}`);
    const makeups = await persistence.makeupsFind3({ schoolId: table.schoolId, ...approved, type: 'MAKEUP_CLASS',
      'makeup.date': { $gte: dates.dateKey(year.startDate), $lte: dates.dateKey(year.endDate) } }, session);
    const absences = await persistence.absencesFind3({ schoolId: table.schoolId, ...approved, type: 'TEACHER_ABSENCE',
      fromDate: { $lte: year.endDate }, toDate: { $gte: year.startDate } }, session);
    const absByTeacher = indexAbsences(absences);
    const makeupsBySlot = Map.groupBy(makeups, ({ makeup }) => `${dates.weekday(makeup.date)}:${makeup.period}`);
    return slot => {
      const current = { ...(slot.toObject?.() || slot), classId: table.classId };
      const key = `${current.dayOfWeek}:${current.period}`;
      const room = roomKey(current.room);
      const teacher = idOf(current.teacherId);
      const tableClass = idOf(current.classId);
      for (const other of peerSlots.get(key) || []) {
        if (tableClass === idOf(other.classId)) return 'Trùng lớp với thời khóa biểu khác';
        if (teacher === other._teacherKey) return 'Trùng lịch giáo viên';
        if (room && room === other._roomKey) return 'Trùng phòng học';
      }
      const slotMakeups = makeupsBySlot.get(key) || [];
      if (slotMakeups.some(({ makeup }) => !findAbsence(absByTeacher, current.teacherId, makeup.date, current.period) && overlaps(current, makeup))) {
        return 'TKB trùng lịch dạy bù đã duyệt';
      }
      return null;
    };
  };
  const validateWeekly = async (table, session, includeDrafts) => {
    const conflictFor = await weeklyConflicts(table, session, includeDrafts);
    for (const slot of table.slots) {
      const conflict = conflictFor(slot);
      if (conflict) throw new ApiError(409, `${conflict} (ngày ${slot.dayOfWeek}, tiết ${slot.period})`);
    }
  };
  return { schedule, prepareAbsence, prepareMakeup, makeupAvailability, makeupRooms, validateMakeup, validateAbsence, validateWeekly, weeklyConflicts };
  
}

class TeachingScheduleService {
  constructor(dependencies) {
    Object.assign(this, createTeachingScheduleService(dependencies));
  }
}

module.exports = TeachingScheduleService;
