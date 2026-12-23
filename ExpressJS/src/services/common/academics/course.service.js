const ApiError = require('../../../utils/common/http/api-error.util');
const { ROLES } = require('../../../config/constants/roles.config');
const learningResources = ['materials', 'assignments', 'exams'];
const courseResources = [...learningResources, 'attendance', 'grades'];
const teacherRoles = [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER];
const personalRoles = [ROLES.STUDENT, ROLES.PARENT];
const sameId = (left, right) => Boolean(left && right) && String(left._id || left) === String(right._id || right);
const resourceKey = item => item.type + ':' + item.resourceId;

class CourseService {
  constructor(dependencies) {
    const { persistence, services } = dependencies;
    this.persistence = persistence;
    this.services = services;
    this.scope = services['data-scope'];
    this.cache = services['role-permission-cache'];
  }

  async permissions(actor) {
    const personal = personalRoles.includes(actor.role);
    const own = personal && await this.cache.canAccess(actor.role, 'own_data', 'view');
    const read = await Promise.all(courseResources.map(resource => own || this.cache.canAccess(actor.role, resource, 'view')));
    if (!read.some(Boolean)) throw new ApiError(403, 'Không có quyền xem môn học');
    const write = await Promise.all(learningResources.map(resource => this.cache.canAccess(actor.role, resource, 'update')));
    return { materials: read[0], assignments: read[1], exams: read[2], attendance: read[3], grades: read[4], manage: !personal && write.some(Boolean) };
  }

  async assignmentFilter(actor) {
    const filter = await this.scope.schoolScope(actor);
    if (teacherRoles.includes(actor.role)) filter.teacherId = actor._id;
    const ids = await this.scope.personalStudentIds(actor);
    if (ids !== null) {
      const students = await this.persistence.students({ ...filter, _id: { $in: ids } });
      filter.classId = { $in: students.map(student => student.classId).filter(Boolean) };
    }
    return filter;
  }

  validAssignment(row) {
    return row.classId && row.subjectId && row.academicYearId
      && sameId(row.classId.schoolId, row.schoolId)
      && sameId(row.subjectId.schoolId, row.schoolId)
      && sameId(row.academicYearId.schoolId, row.schoolId)
      && sameId(row.classId.academicYearId, row.academicYearId);
  }

  summarize(course, rows, permissions) {
    const { classId, subjectId, academicYearId } = rows[0];
    return {
      _id: course._id, schoolId: course.schoolId,
      classId: classId._id, className: classId.name,
      subjectId: subjectId._id, subjectName: subjectId.name,
      academicYearId: academicYearId._id, academicYearName: academicYearId.name,
      isCurrent: academicYearId.isCurrent,
      teachers: [...new Map(rows.filter(row => row.teacherId).map(row => [String(row.teacherId._id), row.teacherId.name])).values()],
      permissions,
    };
  }

  async list(actor) {
    const permissions = await this.permissions(actor);
    const rows = await this.persistence.assignments(await this.assignmentFilter(actor));
    const groups = new Map();
    for (const row of rows.filter(row => this.validAssignment(row))) {
      const key = [row.schoolId, row.classId._id, row.subjectId._id, row.academicYearId._id].map(String).join(':');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    const result = [];
    for (const group of groups.values()) {
      const row = group[0];
      const course = await this.persistence.ensureCourse({ schoolId: row.schoolId, classId: row.classId._id, subjectId: row.subjectId._id, academicYearId: row.academicYearId._id });
      result.push(this.summarize(course, group, permissions));
    }
    return result.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || a.subjectName.localeCompare(b.subjectName, 'vi') || a.className.localeCompare(b.className, 'vi'));
  }

  async resolve(actor, id) {
    const permissions = await this.permissions(actor);
    const course = await this.persistence.course({ ...await this.scope.schoolScope(actor), _id: this.scope.objectId(id) });
    if (!course) throw new ApiError(404, 'Không tìm thấy môn học');
    const filter = await this.assignmentFilter(actor);
    if (filter.classId && !filter.classId.$in.some(classId => sameId(classId, course.classId))) throw new ApiError(404, 'Không tìm thấy môn học');
    const rows = (await this.persistence.assignments({ ...filter, schoolId: course.schoolId, classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId })).filter(row => this.validAssignment(row));
    if (!rows.length) throw new ApiError(404, 'Không tìm thấy môn học');
    return this.summarize(course, rows, permissions);
  }

  async activities(actor, course) {
    const params = { classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId };
    const [materials, assignments, exams] = await Promise.all([
      course.permissions.materials ? this.services.resource.listMaterials(actor, params) : [],
      course.permissions.assignments ? this.services.homework.listHomeworks(actor, params) : [],
      course.permissions.exams ? this.services.exam.listExams(actor, { ...params, activityType: 'ALL' }) : [],
    ]);
    const matches = row => sameId(row.schoolId, course.schoolId) && sameId(row.classId, course.classId) && sameId(row.subjectId, course.subjectId);
    const withYear = row => matches(row) && sameId(row.academicYearId, course.academicYearId);
    const item = (row, type, values) => ({ type, resourceId: row._id, title: row.title, ...values });
    return [
      ...materials.filter(matches).map(row => item(row, 'MATERIAL', { topic: row.topic, isShared: row.isShared })),
      ...assignments.filter(withYear).map(row => item(row, 'ASSIGNMENT', { status: row.status, startAt: row.availableFrom, endAt: row.dueAt })),
      ...exams.filter(withYear).map(row => item(row, 'EXAM', { activityType: row.activityType || 'EXAM', status: row.status, startAt: row.startAt, endAt: row.endAt })),
    ];
  }

  async detail(actor, id) {
    const course = await this.resolve(actor, id);
    const [sections, placements, activities] = await Promise.all([
      this.persistence.sections(course._id), this.persistence.placements(course._id), this.activities(actor, course),
    ]);
    const byItem = new Map(placements.map(item => [resourceKey(item), String(item.sectionId)]));
    const sectionIds = new Set(sections.map(section => String(section._id)));
    const grouped = activities.map(item => {
      const sectionId = byItem.get(resourceKey(item));
      return { ...item, sectionId: sectionIds.has(sectionId) ? sectionId : null };
    });
    return { ...course, sections: [{ _id: null, title: 'Nội dung chung', items: grouped.filter(item => !item.sectionId) }, ...sections.map(section => ({ ...section, items: grouped.filter(item => item.sectionId === String(section._id)) }))] };
  }

  async requireManage(actor, id) {
    const course = await this.resolve(actor, id);
    if (!course.permissions.manage) throw new ApiError(403, 'Không có quyền quản lý môn học');
    return course;
  }

  sectionValues(data) {
    const title = typeof data.title === 'string' ? data.title.trim() : '';
    if (!title || title.length > 120 || ![1, 2].includes(data.semester)) throw new ApiError(400, 'Tên chương hoặc học kỳ không hợp lệ');
    const order = data.order ?? 0;
    if (!Number.isInteger(order) || order < 0) throw new ApiError(400, 'Thứ tự không hợp lệ');
    return { title, semester: data.semester, order };
  }

  async createSection(actor, id, data) {
    const course = await this.requireManage(actor, id);
    return this.persistence.createSection({ ...this.sectionValues(data), courseId: course._id, schoolId: course.schoolId });
  }

  async updateSection(actor, id, sectionId, data) {
    const course = await this.requireManage(actor, id);
    const section = await this.persistence.updateSection({ _id: this.scope.objectId(sectionId), courseId: course._id }, this.sectionValues(data));
    if (!section) throw new ApiError(404, 'Không tìm thấy chương');
    return section;
  }

  async place(actor, id, data) {
    const course = await this.requireManage(actor, id);
    const resourceId = this.scope.objectId(data.resourceId);
    const type = data.type;
    const permission = { MATERIAL: 'materials', ASSIGNMENT: 'assignments', EXAM: 'exams' }[type];
    if (!permission || !await this.cache.canAccess(actor.role, permission, 'update')) throw new ApiError(403, 'Không có quyền sắp xếp hoạt động');
    const activities = await this.activities(actor, course);
    if (!activities.some(item => item.type === type && sameId(item.resourceId, resourceId))) throw new ApiError(404, 'Không tìm thấy hoạt động trong môn học');
    const filter = { courseId: course._id, type, resourceId };
    if (!data.sectionId) {
      await this.persistence.unplace(filter);
      return true;
    }
    const section = await this.persistence.section({ _id: this.scope.objectId(data.sectionId), courseId: course._id });
    if (!section) throw new ApiError(404, 'Không tìm thấy chương');
    return this.persistence.place(filter, section._id, course.schoolId);
  }
}
module.exports = CourseService;
