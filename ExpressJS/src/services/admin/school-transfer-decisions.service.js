const ApiError = require('../../utils/common/http/api-error.util');
const { educationLevelForGrade } = require('../../utils/common/academics/education-level.util');
const {
  EDUCATION_LEVELS, admin, assertDestinationLevel, batchEntries, batchResult, byId, currentLevel, event, failure, key,
  notificationRows, publishNotifications, receivingPrincipal, same, snapshots, sourceScope, text, uniqueIds,
} = require('../../utils/common/academics/school-transfer.util');

const ACTIONS = ['start', 'approve', 'accept', 'reject', 'cancel', 'assign'];
const CHANGES_STUDENT = ['approve', 'accept', 'assign'];
const released = request => Boolean(request.sentAt) || request.status === 'APPROVED' || request.status === 'IN_REVIEW';
const isReceiving = (request, action) =>
  ['start', 'accept', 'assign'].includes(action) || (action === 'reject' && released(request));
const actionSchool = (request, action) => isReceiving(request, action) ? request.toSchoolId : request.fromSchoolId;

function validateAction(data) {
  const { action } = data;
  if (!ACTIONS.includes(action)) throw new ApiError(400, 'Thao tác không hợp lệ');
  return { action, note: ['reject', 'cancel'].includes(action) ? text(data.note, 'Lý do') : '' };
}

function validateState(actor, request, action, sourceSchool) {
  if (!request) throw new ApiError(404, 'Không tìm thấy yêu cầu');
  if (isReceiving(request, action)) receivingPrincipal(actor, request.toSchoolId);
  else if (!sourceScope(actor, sourceSchool)) throw new ApiError(403, 'Ngoài phạm vi trường');

  const valid = {
    start: request.open && request.status === 'PENDING' && Boolean(request.sentAt),
    approve: request.open && request.status === 'PENDING' && !request.sentAt,
    accept: request.open && released(request),
    reject: request.open,
    cancel: request.open,
    assign: request.status === 'ACCEPTED' && !request.toClassId && !request.placementClosedAt,
  };
  if (!valid[action]) throw new ApiError(409, 'Trạng thái yêu cầu đã thay đổi');
}

function validateStudent(request, action, student, source, pending) {
  if (action === 'assign') {
    if (!student || student.status !== 'ACTIVE' || student.classId || !same(student.schoolId, request.toSchoolId) ||
        !same(student.pendingSchoolTransferId, request._id)) {
      throw new ApiError(409, 'Hồ sơ phân lớp của học sinh vừa thay đổi');
    }
    return;
  }
  if (!student || student.status !== 'ACTIVE' || !same(student.schoolId, request.fromSchoolId) || !same(student.classId, request.fromClassId)) {
    throw new ApiError(409, 'Trường hoặc lớp của học sinh đã thay đổi. Hãy hủy yêu cầu và tạo lại');
  }
  const { grade, level } = currentLevel(student, source, pending);
  if (level !== (request.fromEducationLevel || educationLevelForGrade(request.gradeLevel)) ||
      (grade ?? null) !== (request.gradeLevel ?? null)) {
    throw new ApiError(409, 'Khối hoặc cấp học của học sinh đã thay đổi. Hãy tạo lại hồ sơ');
  }
}

function placementIds(data, objectId) {
  const rawGrade = data.gradeLevel;
  const specified = rawGrade !== undefined && rawGrade !== null && rawGrade !== '';
  if (specified && !educationLevelForGrade(rawGrade)) throw new ApiError(400, 'Khối lớp không hợp lệ');
  if (data.toEducationLevel !== undefined && !EDUCATION_LEVELS.includes(data.toEducationLevel)) {
    throw new ApiError(400, 'Cấp học tiếp nhận không hợp lệ');
  }
  return {
    classId: data.classId ? objectId(data.classId, 'classId') : null,
    academicYearId: data.academicYearId ? objectId(data.academicYearId, 'academicYearId') : null,
    gradeLevel: specified ? Number(rawGrade) : undefined,
    educationLevel: data.toEducationLevel,
  };
}

function validatePlacement(request, action, school, ids, target, year, sourceYear) {
  const sourceLevel = request.fromEducationLevel || educationLevelForGrade(request.gradeLevel);
  const legacy = !request.sentAt;
  const savedLevel = request.toEducationLevel || sourceLevel;
  const level = ids.educationLevel || savedLevel;
  if ((action === 'assign' || legacy) && level !== savedLevel) {
    throw new ApiError(400, 'Cấp học phân lớp phải khớp với cấp đã được duyệt');
  }
  assertDestinationLevel(sourceLevel, level, school);
  const gradeLevel = ids.gradeLevel ?? target?.gradeLevel ?? request.toGradeLevel ?? (legacy ? request.gradeLevel : undefined);
  if (gradeLevel !== undefined && (educationLevelForGrade(gradeLevel) !== level || (legacy && gradeLevel !== request.gradeLevel))) {
    throw new ApiError(400, 'Khối lớp phải thuộc cấp học đã đăng ký tiếp nhận');
  }
  if (action === 'assign' && !ids.classId) throw new ApiError(400, 'Cần chọn lớp phân bổ');
  if (ids.classId && (!target || target.status !== 'ACTIVE' || !same(target.schoolId, school) ||
      target.gradeLevel !== gradeLevel || (ids.academicYearId && !same(target.academicYearId, ids.academicYearId)))) {
    throw new ApiError(400, 'Lớp đích phải đang hoạt động và phù hợp với trường, năm học và khối đã chọn');
  }
  if ((ids.academicYearId || target || request.toAcademicYearId) && (!year || !same(year.schoolId, school) || year.status !== 'ACTIVE')) {
    throw new ApiError(400, 'Năm học phải đang hoạt động và thuộc trường tiếp nhận');
  }
  if (legacy && target && (!sourceYear || new Date(year.startDate) > new Date(sourceYear.endDate) ||
      new Date(year.endDate) < new Date(sourceYear.startDate))) {
    throw new ApiError(400, 'Năm học lớp đích không phù hợp với năm học hiện tại');
  }
  return { level, gradeLevel, year, target };
}

function notificationContent(request, action, note, schools, target) {
  const from = schools.get(key(request.fromSchoolId));
  const to = schools.get(key(request.toSchoolId));
  if (action === 'approve') return {
    schoolId: request.toSchoolId, title: 'Yêu cầu tiếp nhận học sinh chuyển trường',
    message: `${from?.name || 'Trường đi'} đề nghị chuyển học sinh ${request.studentName} đến trường bạn. Vui lòng xem hồ sơ và xác nhận tiếp nhận.`,
  };
  if (action === 'accept') return {
    schoolId: request.fromSchoolId, title: 'Học sinh chuyển trường đã được tiếp nhận',
    message: `${to?.name || 'Trường tiếp nhận'} đã tiếp nhận học sinh ${request.studentName}${target ? ` vào lớp ${target.name}` : ', đang chờ phân lớp'}.`,
  };
  if (action === 'assign') return {
    schoolId: request.fromSchoolId, title: 'Học sinh chuyển trường đã được phân lớp',
    message: `${to?.name || 'Trường tiếp nhận'} đã phân học sinh ${request.studentName} vào lớp ${target.name}.`,
  };
  if (action === 'reject' && released(request)) return {
    schoolId: request.fromSchoolId, title: 'Yêu cầu chuyển trường bị từ chối',
    message: `${to?.name || 'Trường tiếp nhận'} đã từ chối tiếp nhận học sinh ${request.studentName}. Lý do: ${note}`,
  };
  if (action === 'cancel' && released(request)) return {
    schoolId: request.toSchoolId, title: 'Yêu cầu chuyển trường đã hủy',
    message: `${from?.name || 'Trường đi'} đã hủy yêu cầu chuyển học sinh ${request.studentName}. Lý do: ${note}`,
  };
  return null;
}

function createTransferDecisions(dependencies) {
  const { persistence: repo, services } = dependencies;
  const { objectId } = services['data-scope'];
  const transaction = services['schedule-transaction'];
  const maxStudents = subscription => subscription?.maxStudents ??
    (services.subscription.PLAN_DEFAULTS[subscription?.plan] || services.subscription.PLAN_DEFAULTS.FREE).maxStudents;

  const collect = async (actor, entries, data, action, session, schoolId) => {
    const requests = byId(await repo.findRows({ _id: { $in: entries.filter(entry => entry.id).map(entry => entry.id) } }, session));
    const schoolIds = uniqueIds([...requests.values()].flatMap(row => [row.fromSchoolId, row.toSchoolId]));
    const schools = byId(await repo.schools({ _id: { $in: schoolIds } }, session));
    const candidates = [];
    const errors = new Map();
    for (const { id } of entries.filter(entry => entry.id)) {
      const request = requests.get(key(id));
      let studentName;
      try {
        if (request && schoolId && !same(schoolId, actionSchool(request, action))) throw new ApiError(409, 'Trạng thái yêu cầu đã thay đổi');
        validateState(actor, request, action, schools.get(key(request?.fromSchoolId)));
        studentName = request.studentName;
        const selected = data.assignments?.[key(id)] || data;
        const ids = ['accept', 'assign'].includes(action) ? placementIds(selected, objectId) : {};
        candidates.push({ request, ids });
      } catch (error) {
        errors.set(key(id), failure('_id', id, error, studentName));
      }
    }
    return { candidates, schools, errors };
  };

  const inspect = async ({ candidates, schools, errors }, action, session) => {
    if (!candidates.length || !CHANGES_STUDENT.includes(action)) return candidates;
    const classIds = uniqueIds(candidates.flatMap(({ request, ids }) => [request.fromClassId, ids.classId]));
    const destinationIds = uniqueIds(candidates.map(({ request }) => request.toSchoolId));
    const load = [
      () => repo.students({ _id: { $in: candidates.map(({ request }) => request.studentId) } }, null, session),
      () => repo.classrooms({ _id: { $in: classIds } }, session),
      () => action === 'approve' ? null : repo.studentCounts(destinationIds, classIds, session),
      () => action === 'accept' ? repo.subscriptions(destinationIds, session) : [],
    ];
    const loaded = [];
    if (session) {
      for (const read of load) loaded.push(await read());
    } else loaded.push(...await Promise.all(load.map(read => read())));
    const [studentRows, classroomRows, counts, subscriptions] = loaded;
    const students = byId(studentRows);
    const classes = byId(classroomRows);
    const plans = new Map(subscriptions.map(plan => [key(plan.schoolId), plan]));
    const placementIdsInUse = uniqueIds(studentRows.map(row => row.pendingSchoolTransferId));
    const pending = byId(await repo.findRows({ _id: { $in: placementIdsInUse }, status: 'ACCEPTED' }, session));
    const years = action === 'approve' ? new Map() : byId(await repo.years(uniqueIds([
      ...classroomRows.map(row => row.academicYearId),
      ...candidates.flatMap(({ request, ids }) => [request.toAcademicYearId, ids.academicYearId]),
    ]), session));
    const valid = [];
    for (const { request, ids } of candidates) {
      try {
        const student = students.get(key(request.studentId));
        const source = classes.get(key(request.fromClassId));
        validateStudent(request, action, student, source, pending.get(key(student?.pendingSchoolTransferId)));
        const schoolKey = key(request.toSchoolId);
        const school = schools.get(schoolKey);
        if (action === 'approve') {
          const level = request.fromEducationLevel || educationLevelForGrade(request.gradeLevel);
          assertDestinationLevel(level, request.toEducationLevel || level, school);
          valid.push({ request, student });
          continue;
        }
        const target = classes.get(key(ids.classId));
        const year = years.get(key(ids.academicYearId || target?.academicYearId || request.toAcademicYearId));
        const placement = validatePlacement(request, action, school, ids, target, year, years.get(key(source?.academicYearId)));
        const classKey = key(target);
        if (target && (counts.classroom.get(classKey) || 0) >= target.maxStudents) throw new ApiError(409, 'Lớp đích đã đủ sĩ số');
        if (action === 'accept' && (counts.school.get(schoolKey) || 0) >= maxStudents(plans.get(schoolKey))) {
          throw new ApiError(409, 'Trường tiếp nhận đã đạt giới hạn học sinh');
        }
        if (target) counts.classroom.set(classKey, (counts.classroom.get(classKey) || 0) + 1);
        if (action === 'accept') counts.school.set(schoolKey, (counts.school.get(schoolKey) || 0) + 1);
        valid.push({ request, student, placement, school });
      } catch (error) {
        errors.set(key(request), failure('_id', request._id, error, request.studentName));
      }
    }
    return valid;
  };

  const successfulRow = (request, status = request.status) =>
    ({ _id: request._id, studentName: request.studentName, status, ok: true });

  const orderedResults = (entries, results) => entries.map(entry =>
    entry.error ? failure('_id', entry.rawId, entry.error) : results.get(key(entry.id)));

  const previewDecisions = async (actor, data = {}) => {
    admin(actor);
    const { action } = validateAction(data);
    const entries = batchEntries(data.ids, objectId, 'transferId');
    const context = await collect(actor, entries, data, action);
    const valid = await inspect(context, action);
    for (const { request } of valid) context.errors.set(key(request), successfulRow(request));
    return batchResult(orderedResults(entries, context.errors));
  };

  const writeGroup = async (actor, action, note, context, valid, session) => {
    const handovers = ['accept', 'approve'].includes(action) && valid.length
      ? await snapshots(repo, valid.map(row => row.student), session) : new Map();
    const status = { start: 'IN_REVIEW', approve: 'APPROVED', accept: 'ACCEPTED', reject: 'REJECTED', cancel: 'CANCELLED', assign: 'ACCEPTED' }[action];
    const studentWrites = [];
    const requestWrites = [];
    const notifications = [];
    for (const { request, student, placement, school } of valid) {
      const updated = { status };
      const now = new Date();
      if (['approve', 'accept'].includes(action)) Object.assign(updated, {
        handover: handovers.get(key(student)), approvedBy: actor._id, approvedAt: now,
      });
      if (['accept', 'reject', 'cancel'].includes(action)) Object.assign(updated, { open: false, completedAt: now });
      if (placement) Object.assign(updated, {
        requestedEducationLevel: request.requestedEducationLevel || request.toEducationLevel || placement.level,
        toEducationLevel: placement.level, toGradeLevel: placement.gradeLevel,
        toAcademicYearId: placement.year?._id, toClassId: placement.target?._id || null,
      });
      if (action === 'accept') {
        studentWrites.push(repo.moveStudentOperation(student, placement.target, school, request));
        if (student.pendingSchoolTransferId) requestWrites.push({ updateOne: {
          filter: { _id: student.pendingSchoolTransferId, toSchoolId: student.schoolId, status: 'ACCEPTED', toClassId: null },
          update: { $set: { placementClosedAt: now }, $push: { history: event('PLACEMENT_CLOSED', actor) } },
        } });
      }
      if (action === 'assign') studentWrites.push(repo.assignStudentOperation(student, placement.target, request));
      requestWrites.push({ updateOne: {
        filter: { _id: request._id, status: request.status, open: request.open },
        update: { $set: updated, $push: { history: event(action.toUpperCase(), actor, note, placement) } },
      } });
      const notice = notificationContent(request, action, note, context.schools, placement?.target);
      if (notice) notifications.push({ ...notice, request: { ...request, status } });
      context.errors.set(key(request), successfulRow(request, status));
    }
    if (studentWrites.length && (await repo.writeStudents(studentWrites, session)).matchedCount !== studentWrites.length) {
      throw new ApiError(409, 'Hồ sơ học sinh vừa thay đổi');
    }
    if (requestWrites.length && (await repo.writeRequests(requestWrites, session)).matchedCount !== requestWrites.length) {
      throw new ApiError(409, 'Trạng thái yêu cầu đã thay đổi');
    }
    if (!notifications.length) return [];
    const admins = await repo.activeSchoolAdmins(uniqueIds(notifications.map(notice => notice.schoolId)), session);
    const bySchool = new Map();
    for (const admin of admins) {
      const group = bySchool.get(key(admin.schoolId)) || [];
      group.push(admin);
      bySchool.set(key(admin.schoolId), group);
    }
    const notices = notifications.flatMap(({ schoolId, request, title, message }) =>
      notificationRows(bySchool.get(key(schoolId)) || [], schoolId, request, actor, title, message));
    return notices.length ? repo.createNotifications(notices, session) : [];
  };

  const decideBatch = async (actor, data = {}) => {
    admin(actor);
    const { action, note } = validateAction(data);
    const entries = batchEntries(data.ids, objectId, 'transferId');
    const context = await collect(actor, entries, data, action);
    const groups = new Map();
    for (const { request } of context.candidates) {
      const schoolId = actionSchool(request, action);
      const group = groups.get(key(schoolId)) || { schoolId, requests: [] };
      group.requests.push(request);
      groups.set(key(schoolId), group);
    }
    for (const { schoolId, requests } of groups.values()) {
      try {
        const committed = await transaction(schoolId, async session => {
          // Cross-school decisions may compete for the same student, and grade writes
          // synchronize on this same academic revision before taking a snapshot.
          await repo.lockStudents(uniqueIds(requests.map(request => request.studentId)), session);
          const current = await collect(actor, requests.map(request => ({ id: request._id })), data, action, session, schoolId);
          const valid = await inspect(current, action, session);
          const notifications = await writeGroup(actor, action, note, current, valid, session);
          return { results: current.errors, notifications };
        });
        for (const [id, result] of committed.results) context.errors.set(id, result);
        publishNotifications(committed.notifications, dependencies);
      } catch (error) {
        for (const request of requests) context.errors.set(key(request), failure('_id', request._id, error, request.studentName));
      }
    }
    return batchResult(orderedResults(entries, context.errors));
  };

  const decide = async (actor, id, data) => {
    const { results: [result] } = await decideBatch(actor, { ...data, ids: [id], assignments: undefined });
    if (!result.ok) throw new ApiError(result.statusCode, result.reason);
    return { _id: result._id, status: result.status };
  };
  return { decide, decideBatch, previewDecisions };
}

class SchoolTransferDecisions {
  constructor(dependencies) {
    Object.assign(this, createTransferDecisions(dependencies));
  }
}

module.exports = SchoolTransferDecisions;
