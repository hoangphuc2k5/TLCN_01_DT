function createAttendanceService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../utils/common/http/api-error.util");
  const eventBus = dependencies.eventBus;
  const { ROLES } = require("../../config/constants/roles.config");
  const { buildExportScope } = dependencies.services["export-scope"];
  const { academicReferences, reference, pick } = dependencies.services["write-scope"];
  const User = "user";
  
  const listAttendance = async (actor, query = {}) => {
    const { filter, studentIds } = await buildExportScope(actor, 'attendance', query);
    if (query.date) {
      const d = new Date(query.date);
      if (!Number.isFinite(d.getTime())) throw new ApiError(400, 'Ngày điểm danh không hợp lệ');
      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      filter.date = { $gte: d, $lt: next };
    }
    const documents = await persistence.documentsFind(filter, {
      populate: [
        { path: 'classId', select: 'name gradeLevel' },
        { path: 'subjectId', select: 'name code' },
        { path: 'teacherId', select: 'name code' },
        { path: 'records.studentId', select: 'name code' },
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
  
  const recordAttendance = async (actor, data) => {
    const { classId, subjectId, date, period, records } = data;
    if (!classId || !date || !records?.length) {
      throw new ApiError(400, 'Thiếu classId/date/records');
    }
    const cls = await academicReferences(actor, data, { homeroomAllowed: !subjectId });
    const schoolId = cls.schoolId;
    if (!Array.isArray(records) || !Number.isFinite(new Date(date).getTime())) throw new ApiError(400, 'Điểm danh không hợp lệ');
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
      date: new Date(date),
      period: period || 1,
      records: records.map(r => pick(r, ['studentId', 'status', 'note'])),
    };
  
    // upsert by class+date+period
    const existing = await persistence.existingFindOne({
      schoolId,
      classId,
      date: payload.date,
      period: payload.period,
    });
  
    let doc;
    if (existing) {
      doc = await persistence.recordAttendanceUpdateById(existing._id, {
        records,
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
