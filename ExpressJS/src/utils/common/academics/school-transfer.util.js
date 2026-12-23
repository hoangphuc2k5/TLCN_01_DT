const ApiError = require('../http/api-error.util');
const { ROLES } = require('../../../config/constants/roles.config');
const { EDUCATION_LEVELS, educationLevelForGrade, getSchoolEducationLevels } = require('./education-level.util');

const STATUSES = ['PENDING', 'IN_REVIEW', 'APPROVED', 'ACCEPTED', 'REJECTED', 'CANCELLED'];
const key = value => String(value?._id || value || '');
const same = (a, b) => key(a) === key(b);
const byId = rows => new Map(rows.map(row => [key(row), row]));
const uniqueIds = values => [...new Map(values.filter(Boolean).map(id => [key(id), id])).values()];
const sourceScope = (actor, school) => school && (
  actor.role === ROLES.SUPER_ADMIN ||
  (actor.role === ROLES.CLUSTER_ADMIN && actor.clusterId && same(actor.clusterId, school.clusterId)) ||
  (actor.role === ROLES.SCHOOL_ADMIN && actor.schoolId && same(actor.schoolId, school))
);

function admin(actor) {
  if (![ROLES.SUPER_ADMIN, ROLES.CLUSTER_ADMIN, ROLES.SCHOOL_ADMIN].includes(actor?.role)) {
    throw new ApiError(403, 'Chỉ quản trị viên được xử lý chuyển trường');
  }
}

function receivingPrincipal(actor, schoolId) {
  if (actor.role !== ROLES.SCHOOL_ADMIN || !actor.schoolId || !same(actor.schoolId, schoolId)) {
    throw new ApiError(403, 'Chỉ hiệu trưởng trường tiếp nhận được xử lý hồ sơ này');
  }
}

function text(value, name) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 1000) {
    throw new ApiError(400, `${name} phải có từ 1 đến 1000 ký tự`);
  }
  return value.trim();
}

function pageOf(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 25);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError(400, 'Trang hoặc số lượng kết quả không hợp lệ');
  }
  return { page, limit, skip: (page - 1) * limit };
}

function batchEntries(rawIds, objectId, field) {
  if (!Array.isArray(rawIds) || !rawIds.length || rawIds.length > 100) {
    throw new ApiError(400, 'Chọn từ 1 đến 100 hồ sơ mỗi lần');
  }
  const seen = new Set();
  return rawIds.map(rawId => {
    let id;
    try { id = objectId(rawId, field); }
    catch (error) { return { rawId: typeof rawId === 'string' ? rawId : '', error }; }
    if (seen.has(key(id))) return { rawId: id, error: new ApiError(400, 'Mục đã được chọn trong danh sách') };
    seen.add(key(id));
    return { id };
  });
}

function failure(field, id, error, studentName) {
  if (!error.isOperational || error.statusCode >= 500) throw error;
  return { [field]: id, studentName, ok: false, reason: error.message, statusCode: error.statusCode };
}

const batchResult = results => ({
  results,
  succeeded: results.filter(row => row.ok).length,
  failed: results.filter(row => !row.ok).length,
});

const event = (action, actor, note = '', placement) => ({
  action, actorId: actor._id, at: new Date(), note,
  ...(placement && {
    educationLevel: placement.level, gradeLevel: placement.gradeLevel,
    academicYearId: placement.year?._id, classId: placement.target?._id,
  }),
});

function assertDestinationLevel(source, target, school) {
  if (!school || school.status !== 'ACTIVE') throw new ApiError(400, 'Trường tiếp nhận phải đang hoạt động');
  const targetIndex = EDUCATION_LEVELS.indexOf(target);
  const sourceIndex = EDUCATION_LEVELS.indexOf(source);
  if (sourceIndex < 0) throw new ApiError(400, 'Chưa xác định được cấp học hiện tại của học sinh');
  if (targetIndex < 0 || !getSchoolEducationLevels(school).includes(target)) {
    throw new ApiError(400, 'Trường tiếp nhận không hỗ trợ cấp học đã chọn');
  }
  if (targetIndex < sourceIndex) throw new ApiError(400, 'Không thể chuyển ngược cấp học');
  if (targetIndex > sourceIndex + 1) throw new ApiError(400, 'Không thể chuyển vượt cấp học');
}

function currentLevel(student, classroom, pendingPlacement) {
  if (classroom && same(classroom.schoolId, student.schoolId)) {
    return { grade: classroom.gradeLevel, level: educationLevelForGrade(classroom.gradeLevel) };
  }
  if (!student.classId && pendingPlacement && same(pendingPlacement.toSchoolId, student.schoolId)) {
    return { grade: pendingPlacement.toGradeLevel, level: pendingPlacement.toEducationLevel || educationLevelForGrade(pendingPlacement.gradeLevel) };
  }
  return {};
}

function notificationRows(recipients, schoolId, request, actor, title, message) {
  return recipients.map(recipient => ({
    userId: recipient._id, schoolId, title, message: `${message} Người thực hiện: ${actor.name || 'Quản trị viên'}.`,
    type: 'SCHOOL_TRANSFER', emailState: 'NOT_REQUESTED',
    meta: { transferId: request._id, studentId: request.studentId, status: request.status, actorId: actor._id },
  }));
}

function publishNotifications(notifications, dependencies) {
  for (const notification of notifications) {
    try { dependencies.eventBus.emit('notification.created', notification.toObject()); }
    catch (error) { dependencies.logger.error('[school-transfer] notification.created', error.message); }
  }
}

async function snapshots(repo, students, session) {
  const previous = await repo.findRows({ studentId: { $in: students.map(student => student._id) }, status: 'ACCEPTED' }, session);
  const previousSchoolIds = uniqueIds(previous.flatMap(row => [row.fromSchoolId, row.toSchoolId]));
  const schools = previousSchoolIds.length ? byId(await repo.schools({ _id: { $in: previousSchoolIds } }, session)) : new Map();
  const history = new Map();
  for (const row of previous) {
    const { _id, fromSchoolId, toSchoolId, fromClassId, toClassId, gradeLevel, fromEducationLevel, requestedEducationLevel, toEducationLevel, toGradeLevel, completedAt } = row;
    const entry = {
      _id, fromSchoolId, toSchoolId, fromClassId, toClassId, gradeLevel, fromEducationLevel,
      requestedEducationLevel, toEducationLevel, toGradeLevel, completedAt,
      fromSchoolName: schools.get(key(fromSchoolId))?.name, toSchoolName: schools.get(key(toSchoolId))?.name,
    };
    const studentHistory = history.get(key(row.studentId)) || [];
    studentHistory.push(entry);
    history.set(key(row.studentId), studentHistory);
  }
  const scopes = students.map(student => ({
    studentId: student._id,
    schoolId: { $in: uniqueIds([student.schoolId, ...(history.get(key(student)) || []).map(row => row.fromSchoolId)]) },
  }));
  const grades = new Map();
  for (const { studentId, ...grade } of await repo.gradesFor(scopes, session)) {
    const studentGrades = grades.get(key(studentId)) || [];
    studentGrades.push(grade);
    grades.set(key(studentId), studentGrades);
  }
  return new Map(students.map(student => [key(student), {
    name: student.name, code: student.code, dateOfBirth: student.dateOfBirth, gender: student.gender,
    classHistory: student.classHistory,
    schoolHistory: (history.get(key(student)) || []).sort((first, second) => new Date(first.completedAt) - new Date(second.completedAt)),
    grades: grades.get(key(student)) || [], capturedAt: new Date(),
  }]));
}

module.exports = {
  EDUCATION_LEVELS, STATUSES, admin, assertDestinationLevel, batchEntries, batchResult, byId, currentLevel, event,
  failure, getSchoolEducationLevels, key, notificationRows, pageOf, publishNotifications, receivingPrincipal,
  same, snapshots, sourceScope, text, uniqueIds,
};
