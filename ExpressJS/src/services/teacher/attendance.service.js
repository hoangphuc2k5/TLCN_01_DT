function createAttendanceService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../utils/common/http/api-error.util");
  const eventBus = dependencies.eventBus;
  const { ROLES } = require("../../config/constants/roles.config");
  const { USER_DISPLAY_FIELDS } = require('../../config/constants/user-reference.config');
  const { buildExportScope } = dependencies.services["export-scope"];
  const { academicReferences, reference, pick } = dependencies.services["write-scope"];
  const User = "user";
  const dates = dependencies.services['schedule-dates'];
  const isTeacher = actor => [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(actor.role);
  const same = (a, b) => String(a?._id || a) === String(b?._id || b);
  const dateKey = value => {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return dates.parseDate(value);
    const instant = new Date(value);
    if (!Number.isFinite(instant.getTime())) throw new ApiError(400, 'Ngày điểm danh không hợp lệ');
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
  };
  // Include legacy ISO instants and canonical date-only records for the same school day.
  const dayRange = key => ({ $gte: new Date(Date.parse(key) - 7 * 3600000), $lt: new Date(Date.parse(key) + 17 * 3600000) });
  
  const listAttendance = async (actor, query = {}) => {
    const { filter, studentIds } = await buildExportScope(actor, 'attendance', query);
    if (query.date) {
      filter.date = dayRange(dateKey(query.date));
    }
    const documents = await persistence.documentsFind(filter, {
      populate: [
        { path: 'classId', select: 'name gradeLevel' },
        { path: 'subjectId', select: 'name code' },
        { path: 'teacherId', select: USER_DISPLAY_FIELDS },
        { path: 'records.studentId', select: USER_DISPLAY_FIELDS },
      ],
      limit: 100,
    });
    if (studentIds === null) return documents;
    const allowed = new Set(studentIds.map(String));
    return documents.map(doc => {
      const result = doc.toObject();
      result.records = result.records.filter(r => allowed.has(String(r.studentId?._id)));
      return result;
    });
  };
  
  const recordAttendance = async (actor, data, { inferSubject = false, strictSubject = false } = {}) => {
    const { classId, date, records } = data;
    let { subjectId } = data;
    if (!classId || !date || !records?.length) {
      throw new ApiError(400, 'Thiếu classId/date/records');
    }
    if (!Array.isArray(records)) throw new ApiError(400, 'Điểm danh không hợp lệ');
    const key = dateKey(date);
    const period = dates.period(data.period ?? 1);
    if (isTeacher(actor)) {
      if (!subjectId && !inferSubject) throw new ApiError(400, 'Cần chọn môn được phân công');
      const schedule = await dependencies.services['teaching-schedule'].schedule(actor, {
        fromDate: key, toDate: key, classId, teacherId: String(actor._id),
      });
      const slots = schedule.filter(slot => slot.kind !== 'CANCELLED' && slot.period === period
        && same(slot.teacherId, actor._id) && same(slot.classId, classId)
        && (!subjectId || same(slot.subjectId, subjectId)));
      if (slots.length !== 1) throw new ApiError(403, 'Chỉ được điểm danh đúng lớp, môn, ngày và tiết dạy trong lịch đã duyệt');
      subjectId = slots[0].subjectId?._id || slots[0].subjectId;
    }
    const cls = await academicReferences(actor, { ...data, subjectId }, { homeroomAllowed: false });
    const schoolId = cls.schoolId;
    const ids = new Set();
    for (const r of records) {
      const sid = String(r?.studentId || '').toLowerCase();
      if (!/^[a-f\d]{24}$/.test(sid)) throw new ApiError(400, 'Mã học sinh không hợp lệ');
      if (ids.has(sid)) throw new ApiError(400, 'Học sinh bị trùng');
      ids.add(sid);
    }
    const validCount = await persistence.countValidStudents({
      _id: { $in: [...ids] },
      schoolId,
      classId: cls._id,
      role: ROLES.STUDENT,
    });
    if (validCount !== ids.size) {
      // Fall back to per-student check to preserve exact error message/status code on invalid rows.
      for (const sid of ids) {
        await reference(User, sid, schoolId, { classId: cls._id, role: ROLES.STUDENT });
      }
    }
  
    const payload = {
      schoolId,
      classId,
      subjectId: subjectId || null,
      teacherId: actor._id,
      date: new Date(key),
      period,
      records: records.map(r => pick(r, ['studentId', 'status', 'note'])),
    };
  
    // upsert by class+date+period
    const existing = await persistence.existingFindOne({
      schoolId,
      classId,
      date: dayRange(key),
      period: payload.period,
    });
  
    let doc;
    if (existing) {
      const differentSubject = existing.subjectId && !same(existing.subjectId, subjectId);
      if ((isTeacher(actor) && (!same(existing.teacherId, actor._id) || differentSubject)) || (strictSubject && differentSubject)) {
        throw new ApiError(409, 'Tiết này đã có điểm danh khác; cần người quản lý kiểm tra');
      }
      doc = await persistence.recordAttendanceUpdateById(existing._id, {
        records: payload.records,
        date: payload.date,
        subjectId: payload.subjectId,
        teacherId: actor._id,
      });
    } else {
      doc = await persistence.recordAttendanceCreate(payload);
    }
  
    eventBus.emit('attendance.recorded', {
      schoolId,
      classId,
      records,
      date: payload.date,
    });
  
    return doc;
  };
  
  return { listAttendance, recordAttendance };
  
}

class AttendanceService {
  constructor(dependencies) {
    Object.assign(this, createAttendanceService(dependencies));
  }
}

module.exports = AttendanceService;
