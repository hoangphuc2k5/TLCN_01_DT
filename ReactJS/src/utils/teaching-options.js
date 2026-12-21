export const teachingId = value => value == null ? '' : String(value._id || value);

export function teachingOptions({ user, assignments, classes, subjects, years = [], classId, academicYearId }) {
  const restricted = ['SUBJECT_TEACHER', 'HOMEROOM_TEACHER'].includes(user?.role);
  if (!restricted) return { restricted, classes, subjects, years };
  const own = assignments.filter(item => teachingId(item.teacherId) === teachingId(user?._id));
  const year = teachingId(academicYearId), classroom = teachingId(classId);
  const inYear = own.filter(item => !year || teachingId(item.academicYearId) === year);
  const inClass = inYear.filter(item => !classroom || teachingId(item.classId) === classroom);
  const classIds = new Set(inYear.map(item => teachingId(item.classId)));
  const subjectIds = new Set(inClass.map(item => teachingId(item.subjectId)));
  const yearIds = new Set(own.filter(item => !classroom || teachingId(item.classId) === classroom).map(item => teachingId(item.academicYearId)));
  return {
    restricted,
    classes: classes.filter(item => classIds.has(teachingId(item))),
    subjects: subjects.filter(item => subjectIds.has(teachingId(item))),
    years: years.filter(item => yearIds.has(teachingId(item))),
  };
}
