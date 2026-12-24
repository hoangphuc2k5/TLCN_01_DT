function createAcademicService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../utils/common/http/api-error.util");
  const { ROLES } = require("../../config/constants/roles.config");
  const { educationLevelForGrade, getSchoolEducationLevels } = require('../../utils/common/academics/education-level.util');
  const User = "user";
  const { schoolScope, personalStudentIds, objectId } = dependencies.services["data-scope"];
  const { targetSchool, reference, scopedDocument, pick, teaching } = dependencies.services["write-scope"];
  const transaction = dependencies.services['schedule-transaction'];
  
  const requireSchoolId = targetSchool;
  const classFields = ['name', 'gradeLevel', 'academicYearId', 'homeroomTeacherId', 'room', 'maxStudents', 'status'];
  const classReferences = async (data, schoolId) => {
    await reference("academic-year", data.academicYearId, schoolId);
    if (data.homeroomTeacherId) await reference(User, data.homeroomTeacherId, schoolId, { role: { $in: [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER] } });
  };

  const validateSchoolGrade = async (actor, schoolId, grade, session) => {
    const school = await persistence.schoolForClass(schoolId, session);
    if (actor.role === ROLES.CLUSTER_ADMIN && String(school.clusterId) !== String(actor.clusterId)) {
      throw new ApiError(403, 'Trường ngoài phạm vi');
    }
    const level = educationLevelForGrade(grade);
    if (!getSchoolEducationLevels(school).includes(level)) {
      throw new ApiError(400, 'Khối lớp không thuộc cấp học của trường');
    }
  };
  
  // Academic years
  const listAcademicYears = async (actor, query = {}) => {
    const scope = await schoolScope(actor);
    return persistence.listAcademicYearsFind({ $and: [scope, query.schoolId ? { schoolId: objectId(query.schoolId) } : {}] });
  };
  
  const createAcademicYear = async (actor, data) => {
    const schoolId = await requireSchoolId(actor, data.schoolId);
    const payload = pick(data, ['name', 'startDate', 'endDate', 'isCurrent', 'status']);
    await persistence.createAcademicYearNewDocument({ ...payload, schoolId });
    if (data.isCurrent) {
      await persistence.createAcademicYearUpdateMany({ schoolId }, { isCurrent: false });
    }
    return persistence.createAcademicYearCreate({ ...payload, schoolId });
  };
  
  // Classes
  const listClasses = async (actor, query = {}) => {
    const filter = await schoolScope(actor);
    if (query.schoolId) filter.$and = [{ schoolId: objectId(query.schoolId, 'schoolId') }];
    if (query.academicYearId) filter.academicYearId = query.academicYearId;
    if (query.gradeLevel !== undefined) {
      if (!educationLevelForGrade(query.gradeLevel)) throw new ApiError(400, 'Khối lớp không hợp lệ');
      filter.gradeLevel = Number(query.gradeLevel);
    }
    const personal = await personalStudentIds(actor);
    if (personal !== null) {
      const students = await persistence.studentsFind({ _id: { $in: personal } });
      filter._id = { $in: students.map(s => s.classId).filter(Boolean) };
    } else if ([ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(actor.role)) {
      const assignments = await persistence.assignmentsFind({ schoolId: actor.schoolId, teacherId: actor._id }, { limit: 10000 });
      filter.$or = [{ _id: { $in: assignments.map(a => a.classId) } }, { homeroomTeacherId: actor._id }];
    }
    const classes = await persistence.listClassesFind(filter, {
      populate: [{ path: 'homeroomTeacherId', select: 'name code email' }, { path: 'academicYearId' }],
      limit: 200,
    });
    return Promise.all(classes.map(async cls => {
      const [students, assignment, attendance, grade, timetable, course] = await Promise.all([
        persistence.studentsFind({ schoolId: cls.schoolId, classId: cls._id }, { limit: 1 }),
        persistence.assignmentFindOne({ schoolId: cls.schoolId, classId: cls._id }),
        persistence.attendanceFindOne({ schoolId: cls.schoolId, classId: cls._id }),
        persistence.gradeFindOne({ schoolId: cls.schoolId, classId: cls._id }),
        persistence.timetableFindOne({ schoolId: cls.schoolId, classId: cls._id }),
        persistence.courseFindOne({ schoolId: cls.schoolId, classId: cls._id }),
      ]);
      const value = cls.toObject?.() || cls;
      return { ...value, isInUse: Boolean(students?.length || assignment || attendance || grade || timetable || course) };
    }));
  };
  
  const createClass = async (actor, data) => {
    const schoolId = await requireSchoolId(actor, data.schoolId);
    if (!data.name || !data.academicYearId || data.gradeLevel == null) {
      throw new ApiError(400, 'Thiếu name/academicYearId/gradeLevel');
    }
    await classReferences(data, schoolId);
    return transaction(schoolId, async session => {
      await validateSchoolGrade(actor, schoolId, data.gradeLevel, session);
      return persistence.createClassCreate({ ...pick(data, classFields), schoolId }, session);
    });
  };
  
  const updateClass = async (actor, id, data) => {
    const cls = await scopedDocument("class", actor, id);
    if (!cls) throw new ApiError(404, 'Không tìm thấy lớp');
    if (actor.role !== ROLES.SUPER_ADMIN && String(cls.schoolId) !== String(actor.schoolId)) {
      throw new ApiError(403, 'Ngoài phạm vi');
    }
    const payload = pick(data, classFields);
    if (payload.gradeLevel === undefined && payload.status !== 'ACTIVE') {
      await classReferences({ ...cls.toObject(), ...payload }, cls.schoolId);
      return persistence.updatedUpdateById(id, payload);
    }
    return transaction(cls.schoolId, async session => {
      const current = await persistence.classForUpdate(id, cls.schoolId, session);
      if (!current) throw new ApiError(404, 'Không tìm thấy lớp');
      const changes = { ...current.toObject(), ...payload };
      const gradeChanged = payload.gradeLevel !== undefined && payload.gradeLevel !== current.gradeLevel;
      const reactivating = payload.status === 'ACTIVE' && current.status !== 'ACTIVE';
      if (gradeChanged || reactivating) {
        await validateSchoolGrade(actor, cls.schoolId, changes.gradeLevel, session);
      }
      await classReferences(changes, cls.schoolId);
      return persistence.updatedUpdateById(id, payload, session);
    });
  };
  
  const deleteClass = async (actor, id) => {
    const cls = await scopedDocument("class", actor, id);
    if (!cls) throw new ApiError(404, 'Không tìm thấy lớp');
    if (actor.role !== ROLES.SUPER_ADMIN && String(cls.schoolId) !== String(actor.schoolId)) {
      throw new ApiError(403, 'Ngoài phạm vi');
    }
    const [student, assignment, attendance, grade, timetable, course] = await Promise.all([
      persistence.studentsFind({ schoolId: cls.schoolId, classId: id }, { limit: 1 }),
      persistence.assignmentFindOne({ schoolId: cls.schoolId, classId: id }),
      persistence.attendanceFindOne({ schoolId: cls.schoolId, classId: id }),
      persistence.gradeFindOne({ schoolId: cls.schoolId, classId: id }),
      persistence.timetableFindOne({ schoolId: cls.schoolId, classId: id }),
      persistence.courseFindOne({ schoolId: cls.schoolId, classId: id }),
    ]);
    if (student?.length || assignment || attendance || grade || timetable || course) {
      throw new ApiError(409, 'Không thể xóa lớp đang có học sinh, phân công hoặc dữ liệu học vụ');
    }
    await persistence.deleteClassDeleteById(id);
    return true;
  };
  
  // Subjects
  const listSubjects = async (actor, query = {}) => {
    const filter = { $and: [await schoolScope(actor), query.schoolId ? { schoolId: objectId(query.schoolId) } : {}] };
    const subjects = await persistence.listSubjectsFind(filter);
    return Promise.all(subjects.map(async subject => {
      const [assignment, attendance, grade, course] = await Promise.all([
        persistence.assignmentFindOne({ subjectId: subject._id }),
        persistence.attendanceFindOne({ subjectId: subject._id }),
        persistence.gradeFindOne({ subjectId: subject._id }),
        persistence.courseFindOne({ subjectId: subject._id }),
      ]);
      const value = subject.toObject?.() || subject;
      return { ...value, isInUse: Boolean(assignment || attendance || grade || course) };
    }));
  };
  
  const createSubject = async (actor, data) => {
    const schoolId = await requireSchoolId(actor, data.schoolId);
    if (!data.name || !data.code) throw new ApiError(400, 'Thiếu name/code');
    return persistence.createSubjectCreate({ ...pick(data, ['name', 'code', 'gradeLevels', 'status']), schoolId });
  };
  
  const updateSubject = async (actor, id, data) => {
    await scopedDocument("subject", actor, id);
    const subject = await persistence.subjectUpdateById(id, pick(data, ['name', 'code', 'gradeLevels', 'status']));
    if (!subject) throw new ApiError(404, 'Không tìm thấy môn');
    return subject;
  };

  const deleteSubject = async (actor, id) => {
    const subject = await scopedDocument('subject', actor, id);
    if (!subject) throw new ApiError(404, 'Không tìm thấy môn');
    const [assignment, attendance, grade, course] = await Promise.all([
      persistence.assignmentFindOne({ schoolId: subject.schoolId, subjectId: id }),
      persistence.attendanceFindOne({ schoolId: subject.schoolId, subjectId: id }),
      persistence.gradeFindOne({ schoolId: subject.schoolId, subjectId: id }),
      persistence.courseFindOne({ schoolId: subject.schoolId, subjectId: id }),
    ]);
    if (assignment || attendance || grade || course) {
      throw new ApiError(409, 'Không thể xóa môn đang được phân công hoặc đã có dữ liệu điểm danh, điểm số');
    }
    await persistence.subjectDeleteById(id);
    return true;
  };
  
  // Assignments
  const listAssignments = async (actor, query = {}) => {
    const filter = await schoolScope(actor);
    if (query.teacherId) filter.teacherId = query.teacherId;
    if (query.classId) filter.classId = query.classId;
    if (query.academicYearId) filter.academicYearId = query.academicYearId;
    if (
      [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(actor.role)
    ) {
      filter.teacherId = actor._id;
    }
    return persistence.listAssignmentsFind(filter, {
      populate: [{ path: 'teacherId', select: 'name code email' }, { path: 'classId' }, { path: 'subjectId' }, { path: 'academicYearId' }],
      ...(filter.classId ? { limit: 0 } : {}),
    });
  };
  
  const createAssignment = async (actor, data) => {
    const schoolId = await requireSchoolId(actor, data.schoolId);
    const { teacherId, classId, subjectId, academicYearId } = data;
    if (!teacherId || !classId || !subjectId || !academicYearId) {
      throw new ApiError(400, 'Thiếu thông tin phân công');
    }
    await reference(User, teacherId, schoolId, { role: { $in: [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER] } });
    await reference("class", classId, schoolId, { academicYearId: objectId(academicYearId), status: 'ACTIVE' });
    await reference("subject", subjectId, schoolId, { status: 'ACTIVE' });
    await reference("academic-year", academicYearId, schoolId);
    return persistence.createAssignmentCreate({
      schoolId,
      teacherId,
      classId,
      subjectId,
      academicYearId,
    });
  };

  const updateAssignment = async (actor, id, data) => {
    const current = await scopedDocument('teacher-assignment', actor, id);
    if (!current) throw new ApiError(404, 'Không tìm thấy phân công');
    const schoolId = current.schoolId;
    const payload = {
      teacherId: data.teacherId || current.teacherId,
      classId: data.classId || current.classId,
      subjectId: data.subjectId || current.subjectId,
      academicYearId: data.academicYearId || current.academicYearId,
    };
    await reference(User, payload.teacherId, schoolId, { role: { $in: [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER] } });
    await reference('class', payload.classId, schoolId, {
      academicYearId: objectId(payload.academicYearId),
      ...(String(payload.classId) === String(current.classId) ? {} : { status: 'ACTIVE' }),
    });
    await reference('subject', payload.subjectId, schoolId, String(payload.subjectId) === String(current.subjectId) ? {} : { status: 'ACTIVE' });
    await reference('academic-year', payload.academicYearId, schoolId);
    return persistence.assignmentUpdateById(id, payload);
  };
  
  const deleteAssignment = async (actor, id) => {
    const assignment = await scopedDocument('teacher-assignment', actor, id);
    const timetable = await persistence.timetableFindOne({
      schoolId: assignment.schoolId,
      classId: assignment.classId,
      academicYearId: assignment.academicYearId,
      slots: { $elemMatch: { teacherId: assignment.teacherId, subjectId: assignment.subjectId } },
    });
    if (timetable) throw new ApiError(409, 'Hãy xóa hoặc điều chỉnh thời khóa biểu trước khi xóa phân công');
    await persistence.deleteAssignmentDeleteById(id);
    return true;
  };
  
  const listStudentsInClass = async (actor, classId) => {
    const cls = await scopedDocument("class", actor, classId);
    await teaching(actor, cls, null, true);
    const personal = await personalStudentIds(actor);
    return persistence.listStudentsInClassFind({ schoolId: cls.schoolId, classId, role: ROLES.STUDENT, ...(personal !== null ? { _id: { $in: personal } } : {}) }, { select: 'name code classId schoolId role', sort: { name: 1 }, limit: 100 });
  };
  
  return {
    listAcademicYears,
    createAcademicYear,
    listClasses,
    createClass,
    updateClass,
    deleteClass,
    listSubjects,
    createSubject,
    updateSubject,
    deleteSubject,
    listAssignments,
    createAssignment,
    updateAssignment,
    deleteAssignment,
    listStudentsInClass,
  };
  
}

class AcademicService {
  constructor(dependencies) {
    Object.assign(this, createAcademicService(dependencies));
  }
}

module.exports = AcademicService;
