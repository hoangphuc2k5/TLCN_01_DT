function createAnnouncementService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../../utils/common/http/api-error.util");
  const eventBus = dependencies.eventBus;
  const { ROLES } = require("../../../config/constants/roles.config");
  const { ANNOUNCEMENT_SCOPE } = require("../../../config/constants/status.config");
  const { USER_DISPLAY_FIELDS } = require('../../../config/constants/user-reference.config');
  const { academicReferences, targetSchool } = dependencies.services["write-scope"];
  const { objectId, schoolScope } = dependencies.services["data-scope"];
  const { classAudienceScope, roleAudienceScope } = dependencies.services["audience-scope"];
  
  const listAnnouncements = async (actor, query = {}) => {
    const or = [];
    if (actor.role === ROLES.SUPER_ADMIN) {
      // all
    } else if (actor.role === ROLES.CLUSTER_ADMIN) {
      or.push({ scope: ANNOUNCEMENT_SCOPE.SYSTEM });
      or.push({ scope: ANNOUNCEMENT_SCOPE.CLUSTER, clusterId: actor.clusterId });
      or.push({ scope: { $in: [ANNOUNCEMENT_SCOPE.SCHOOL, ANNOUNCEMENT_SCOPE.CLASS] }, ...await schoolScope(actor) });
    } else {
      or.push({ scope: ANNOUNCEMENT_SCOPE.SYSTEM });
      const school = await persistence.schoolFindById(actor.schoolId);
      if (school?.clusterId) or.push({ scope: ANNOUNCEMENT_SCOPE.CLUSTER, clusterId: school.clusterId });
      or.push({ scope: ANNOUNCEMENT_SCOPE.SCHOOL, schoolId: actor.schoolId });
      or.push({ scope: ANNOUNCEMENT_SCOPE.CLASS, schoolId: actor.schoolId, ...await classAudienceScope(actor) });
    }
  
    const filter = { $and: [or.length ? { $or: or } : {}, roleAudienceScope(actor)] };
    if (query.scope) filter.scope = query.scope;
  
    return persistence.listAnnouncementsFind(filter, {
      populate: [
        { path: 'createdBy', select: USER_DISPLAY_FIELDS },
        { path: 'schoolId', select: 'name code' },
        { path: 'classId', select: 'name gradeLevel' },
      ],
      limit: 50,
    });
  };
  
  const createAnnouncement = async (actor, data) => {
    if (!data.title || !data.content) throw new ApiError(400, 'Thiếu title/content');
  
    const scope = actor.role === ROLES.SUPER_ADMIN
      ? data.scope || ANNOUNCEMENT_SCOPE.SYSTEM
      : actor.role === ROLES.CLUSTER_ADMIN
        ? ANNOUNCEMENT_SCOPE.CLUSTER
        : [ROLES.HOMEROOM_TEACHER, ROLES.SUBJECT_TEACHER].includes(actor.role) && data.classId
          ? ANNOUNCEMENT_SCOPE.CLASS
          : ANNOUNCEMENT_SCOPE.SCHOOL;
  
    let schoolId = null, clusterId = null;
    if ([ANNOUNCEMENT_SCOPE.SCHOOL, ANNOUNCEMENT_SCOPE.CLASS].includes(scope)) {
      schoolId = await targetSchool(actor, actor.schoolId || data.schoolId);
      clusterId = (await persistence.createAnnouncementFindById(schoolId)).clusterId;
      if (scope === ANNOUNCEMENT_SCOPE.CLASS && !data.classId) throw new ApiError(400, 'Thông báo lớp cần classId');
      if (data.classId) await academicReferences(actor, data, { homeroomAllowed: true, expectedSchoolId: schoolId });
    } else if (scope === ANNOUNCEMENT_SCOPE.CLUSTER) {
      clusterId = objectId(actor.role === ROLES.CLUSTER_ADMIN ? actor.clusterId : data.clusterId, 'clusterId');
      if (!(await persistence.createAnnouncementExists({ _id: clusterId }))) throw new ApiError(400, 'Cụm không tồn tại');
    }
    const announcement = await persistence.announcementCreate({
      title: data.title,
      content: data.content,
      scope,
      schoolId,
      clusterId,
      classId: scope === ANNOUNCEMENT_SCOPE.CLASS ? data.classId : null,
      createdBy: actor._id,
      targetRoles: data.targetRoles || [],
      isPinned: !!data.isPinned,
    });
  
    // Apply the same class/role audience before emitting content to notification/email listeners.
    let recipients = [];
    const recipientFilter = { schoolId: announcement.schoolId, ...(announcement.targetRoles.length ? { role: { $in: announcement.targetRoles } } : {}) };
    if (scope === ANNOUNCEMENT_SCOPE.SCHOOL && announcement.schoolId) {
      const users = await persistence.usersFind(recipientFilter);
      recipients = users.map((u) => u._id);
    } else if (scope === ANNOUNCEMENT_SCOPE.CLASS && announcement.classId) {
      const students = await persistence.studentsFind({ schoolId: announcement.schoolId, classId: announcement.classId, role: ROLES.STUDENT });
      const assignments = await persistence.assignmentsFind({ schoolId: announcement.schoolId, classId: announcement.classId });
      const cls = await persistence.clsFindById(announcement.classId);
      const users = await persistence.usersFind2({ ...recipientFilter, $or: [
        { role: ROLES.STUDENT, _id: { $in: students.map(s => s._id) } },
        { role: ROLES.PARENT, parentOf: { $in: students.map(s => s._id) } },
        { role: { $in: [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER] }, _id: { $in: [...assignments.map(a => a.teacherId), cls?.homeroomTeacherId].filter(Boolean) } },
      ] });
      recipients = users.map((u) => u._id);
    }
  
    eventBus.emit('announcement.created', { announcement, recipients });
    return announcement;
  };
  
  const deleteAnnouncement = async (actor, id) => {
    const item = await persistence.itemFindById(id);
    if (!item) throw new ApiError(404, 'Không tìm thấy thông báo');
    const inScope = actor.role === ROLES.SUPER_ADMIN ||
      (actor.role === ROLES.CLUSTER_ADMIN && item.clusterId && String(item.clusterId) === String(actor.clusterId)) ||
      (actor.schoolId && item.schoolId && String(item.schoolId) === String(actor.schoolId));
    if (!inScope) {
      throw new ApiError(403, 'Không có quyền xóa');
    }
    await persistence.deleteAnnouncementDeleteById(id);
    return true;
  };
  
  return { listAnnouncements, createAnnouncement, deleteAnnouncement };
  
}

class AnnouncementService {
  constructor(dependencies) {
    Object.assign(this, createAnnouncementService(dependencies));
  }
}

module.exports = AnnouncementService;
