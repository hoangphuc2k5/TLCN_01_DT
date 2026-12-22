function createDataScopeService(dependencies) {
  const persistence = dependencies.persistence;
  const mongoose = require('mongoose');
  const ApiError = require("../../../utils/common/http/api-error.util");
  const { ROLES } = require("../../../config/constants/roles.config");
  
  const objectId = (value, name = 'id') => {
    const raw = value?._id || value;
    if (!mongoose.isObjectIdOrHexString(raw)) throw new ApiError(400, `${name} không hợp lệ`);
    return new mongoose.Types.ObjectId(String(raw));
  };
  
  const schoolScope = async (actor) => {
    if (!actor) throw new ApiError(401, 'Chưa xác thực');
    if (actor.role === ROLES.SUPER_ADMIN) return {};
    if (actor.role === ROLES.CLUSTER_ADMIN) {
      if (!actor.clusterId) throw new ApiError(403, 'Chưa được gán cụm');
      const schools = await persistence.schoolsFind({ clusterId: actor.clusterId });
      return { schoolId: { $in: schools.map(s => s._id) } };
    }
    if (!actor.schoolId) throw new ApiError(403, 'Chưa được gán trường');
    return { schoolId: objectId(actor.schoolId, 'schoolId') };
  };
  
  const personalStudentIds = async (actor) => {
    if (![ROLES.STUDENT, ROLES.PARENT].includes(actor.role)) return null;
    const users = await persistence.usersFind({
      ...await schoolScope(actor), role: ROLES.STUDENT,
      _id: { $in: actor.role === ROLES.STUDENT ? [actor._id] : actor.parentOf || [] },
    });
    return users.map(u => u._id);
  };
  
  const teacherClassScope = async (actor, resource) => {
    if (![ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(actor.role)) return {};
    if (actor.role === ROLES.HOMEROOM_TEACHER && ['parent_meetings', 'class_activities'].includes(resource)) {
      const homeClasses = await persistence.homeClassesFind({ schoolId: actor.schoolId, homeroomTeacherId: actor._id });
      return { classId: { $in: homeClasses.map(c => c._id) } };
    }
    const [assignments, homeClasses] = await Promise.all([
      persistence.assignmentsFind({ schoolId: actor.schoolId, teacherId: actor._id }),
      actor.role === ROLES.HOMEROOM_TEACHER
        ? persistence.homeClassesFind({ schoolId: actor.schoolId, homeroomTeacherId: actor._id })
        : Promise.resolve([]),
    ]);
    const years = resource === 'attendance' ? await persistence.academicYearsFind({
      schoolId: actor.schoolId, _id: { $in: [...assignments, ...homeClasses].map(row => row.academicYearId).filter(Boolean) },
    }) : [];
    const attendanceRule = (classId, academicYearId, subjectId) => {
      const year = years.find(row => String(row._id) === String(academicYearId));
      if (!year?.startDate || !year?.endDate) return null;
      const start = new Date(year?.startDate), end = new Date(year?.endDate);
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start > end) return null;
      // Match both canonical UTC date-only records and legacy instants on the
      // same Vietnam calendar days, including the final day of the school year.
      const from = start.setUTCHours(0, 0, 0, 0) - 7 * 3600000;
      const until = end.setUTCHours(0, 0, 0, 0) + 17 * 3600000;
      return { classId, ...(subjectId ? { subjectId } : {}), date: { $gte: new Date(from), $lt: new Date(until) } };
    };
    const rules = [
      ...assignments.map(a => resource === 'grades'
        ? { classId: a.classId, subjectId: a.subjectId, academicYearId: a.academicYearId }
        : resource === 'exams' ? { classId: a.classId, subjectId: { $in: [a.subjectId, null] }, academicYearId: a.academicYearId }
          : resource === 'attendance' ? (a.subjectId ? attendanceRule(a.classId, a.academicYearId, a.subjectId) : null)
            : resource === 'timetable' ? { classId: a.classId, academicYearId: a.academicYearId }
          : { classId: a.classId }),
      // Exam access includes answer keys and grading; homeroom membership alone is insufficient.
      ...(resource === 'exams' ? [] : homeClasses).map(c => ['grades', 'timetable'].includes(resource)
        ? { classId: c._id, academicYearId: c.academicYearId }
        : resource === 'attendance' ? attendanceRule(c._id, c.academicYearId) : { classId: c._id }),
    ].filter(Boolean);
    return rules.length ? { $or: rules } : { _id: { $in: [] } };
  };
  
  return { objectId, schoolScope, personalStudentIds, teacherClassScope };
  
}

class DataScopeService {
  constructor(dependencies) {
    Object.assign(this, createDataScopeService(dependencies));
  }
}

module.exports = DataScopeService;
