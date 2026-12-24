function createTimetableScopeService(dependencies) {
  const persistence = dependencies.persistence;
  const { schoolScope, personalStudentIds, teacherClassScope, objectId } = dependencies.services["data-scope"];
  const { ROLES } = require('../../../config/constants/roles.config');
  const ApiError = require('../../../utils/common/http/api-error.util');
  
  const execute = async (actor, query = {}) => {
    const clauses = [await schoolScope(actor), await teacherClassScope(actor, 'timetable')];
    const ownTeacher = [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(actor.role);
    const requestedTeacherId = query.teacherId ? objectId(query.teacherId, 'teacherId') : null;
    const teacherId = ownTeacher ? objectId(actor._id) : requestedTeacherId;
    if (ownTeacher && requestedTeacherId && !teacherId.equals(requestedTeacherId)) throw new ApiError(403, 'Giáo viên chỉ được xem lịch dạy của mình');
    if (query.classId) clauses.push({ classId: objectId(query.classId, 'classId') });
    if (query.academicYearId) clauses.push({ academicYearId: objectId(query.academicYearId, 'academicYearId') });
    if (query.schoolId) clauses.push({ schoolId: objectId(query.schoolId, 'schoolId') });
    const ids = await personalStudentIds(actor);
    if (ids !== null) {
      const students = await persistence.studentsFind({ _id: { $in: ids } });
      clauses.push({ classId: { $in: students.map(s => s.classId).filter(Boolean) } });
    }
    return { filter: { $and: clauses }, teacherId, ownTeacher, forStudents: ids !== null };
  };
  return { execute };
  
}

class TimetableScopeService {
  constructor(dependencies) {
    Object.assign(this, createTimetableScopeService(dependencies));
  }
}

module.exports = TimetableScopeService;
