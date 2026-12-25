const { checkPlan, generateTimetable, lessonKey } = require('../../utils/common/scheduling/timetable-planner.util');

function createTimetableService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../utils/common/http/api-error.util");
  const { ROLES } = require("../../config/constants/roles.config");
  const { USER_DISPLAY_FIELDS } = require('../../config/constants/user-reference.config');
  const { schoolScope, objectId } = dependencies.services["data-scope"];
  const scopeFor = dependencies.services["timetable-scope"];
  const transaction = dependencies.services["schedule-transaction"];
  const schedule = dependencies.services["teaching-schedule"];
  const dates = dependencies.services["schedule-dates"];
  
  const listTimetables = async (actor, query = {}) => {
    const { filter, teacherId, ownTeacher, forStudents } = await scopeFor(actor, query);
    if (forStudents) filter.$and.push({ status: 'APPROVED' });
    if (teacherId) filter.$and.push({ 'slots.teacherId': teacherId });
    const tables = await persistence.listTimetablesFind(filter, {
      populate: [
        { path: 'classId' }, { path: 'slots.subjectId' },
        { path: 'slots.teacherId', select: USER_DISPLAY_FIELDS }, { path: 'academicYearId' },
      ],
      select: ownTeacher || forStudents ? '-plan' : undefined,
      limit: 0,
    });
    if (!ownTeacher) return tables;
    return tables.map(table => {
      const result = table.toObject();
      result.slots = result.slots.filter(slot => teacherId.equals(slot.teacherId?._id));
      return result;
    });
  };
  
  const validateReferences = async (schoolId, academicYearId, classId, slots, session = null) => {
    if (!(await persistence.validateReferencesExists({ _id: objectId(classId), schoolId, academicYearId: objectId(academicYearId) }, session)) ||
        !(await persistence.validateReferencesExists2({ _id: academicYearId, schoolId }, session))) throw new ApiError(403, 'Lớp/năm học không thuộc trường');
    const teachers = [...new Set(slots.map(s => String(s.teacherId)))];
    const subjects = [...new Set(slots.map(s => String(s.subjectId)))];
    const teacherCount = await persistence.teacherCountCountDocuments({ _id: { $in: teachers }, schoolId, status: 'ACTIVE', role: { $in: [ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER] } }, session);
    const subjectCount = await persistence.subjectCountCountDocuments({ _id: { $in: subjects }, schoolId }, session);
    if (teacherCount !== teachers.length || subjectCount !== subjects.length) throw new ApiError(403, 'Giáo viên/môn học không thuộc trường hoặc đã ngừng hoạt động');
  };
  const normalizeSlots = slots => {
    if (!Array.isArray(slots) || slots.length > 70) throw new ApiError(400, 'TKB tối đa 70 tiết mỗi tuần');
    const occupied = new Set();
    return slots.map(slot => {
      if (!slot || !Number.isInteger(slot.dayOfWeek) || slot.dayOfWeek < 1 || slot.dayOfWeek > 7) throw new ApiError(400, 'Thứ phải là số nguyên từ 1 đến 7');
      const period = dates.period(slot.period);
      const key = `${slot.dayOfWeek}:${period}`;
      if (occupied.has(key)) throw new ApiError(400, 'Một lớp không thể có hai môn trong cùng tiết');
      occupied.add(key);
      return { dayOfWeek: slot.dayOfWeek, period, teacherId: objectId(slot.teacherId, 'teacherId'),
        subjectId: objectId(slot.subjectId, 'subjectId'), room: dates.room(slot.room), locked: slot.locked === true };
    });
  };
  const normalizePlan = input => {
    if (!Array.isArray(input?.days) || !input.days.length || input.days.length > 7 ||
        input.days.some(day => !Number.isInteger(day) || day < 1 || day > 7) ||
        !Array.isArray(input.lessons) || !input.lessons.length || input.lessons.length > 70) {
      throw new ApiError(400, 'Cần chọn ngày học và cấu hình số tiết theo phân công');
    }
    const keys = new Set();
    const lessons = input.lessons.map(lesson => {
      if (!Number.isInteger(lesson?.count) || lesson.count < 1 || lesson.count > 70) {
        throw new ApiError(400, 'Số tiết mỗi phân công phải từ 1 đến 70');
      }
      const normalized = {
        subjectId: objectId(lesson.subjectId, 'subjectId'), teacherId: objectId(lesson.teacherId, 'teacherId'),
        count: lesson.count, room: dates.room(lesson.room),
      };
      const key = lessonKey(normalized);
      if (keys.has(key)) throw new ApiError(400, 'Phân công bị lặp trong cấu hình');
      keys.add(key);
      return normalized;
    });
    return { days: [...new Set(input.days)].sort(), periods: dates.period(input.periods), lessons };
  };
  const validateAssignments = async (filter, slots, plan, session) => {
    const assignments = await persistence.assignmentsForClass(filter, session);
    const assigned = new Set(assignments.map(lessonKey));
    const lessons = [...slots, ...(plan?.lessons || [])];
    if (lessons.some(lesson => !assigned.has(lessonKey(lesson)))) {
      throw new ApiError(409, 'Có môn và giáo viên không thuộc phân công của lớp trong năm học');
    }
    if (plan) {
      const plannedSubjects = new Set(plan.lessons.map(lesson => String(lesson.subjectId)));
      if (assignments.some(assignment => !plannedSubjects.has(String(assignment.subjectId)))) {
        throw new ApiError(409, 'Cần cấu hình số tiết cho tất cả môn đã phân công của lớp');
      }
    }
  };
  const validatePlan = (plan, slots, complete) => {
    if (!plan) return;
    const error = checkPlan(plan, slots, complete);
    if (error) throw new ApiError(409, error);
  };
  const previewTimetable = async (actor, data) => {
    const filter = { schoolId: actor.schoolId, academicYearId: objectId(data.academicYearId), classId: objectId(data.classId) };
    const existing = await persistence.existingFindOne(filter);
    const plan = data.plan === undefined ? existing?.plan : normalizePlan(data.plan);
    const slots = normalizeSlots(data.slots ?? existing?.slots ?? []);
    await validateReferences(filter.schoolId, filter.academicYearId, filter.classId, [...slots, ...(plan?.lessons || [])]);
    await validateAssignments(filter, slots, plan);
    const table = { ...filter, _id: existing?._id, slots };
    const conflictFor = await schedule.weeklyConflicts(table, null, true);
    if (data.generate !== true) {
      validatePlan(plan, slots, false);
      return { conflicts: slots.flatMap(slot => {
        const reason = conflictFor(slot);
        return reason ? [{ dayOfWeek: slot.dayOfWeek, period: slot.period, reason }] : [];
      }) };
    }
    if (!plan) throw new ApiError(400, 'Cần cấu hình số tiết để tự động xếp lịch');
    const locked = slots.filter(slot => slot.locked);
    validatePlan(plan, locked, false);
    for (const slot of locked) {
      const reason = conflictFor(slot);
      if (reason) throw new ApiError(409, `Tiết khóa (ngày ${slot.dayOfWeek}, tiết ${slot.period}): ${reason}`);
    }
    return generateTimetable(plan, locked, conflictFor);
  };
  const upsertTimetable = async (actor, data) => {
    const { academicYearId, classId, status = 'DRAFT', effectiveFrom, effectiveTo } = data;
    if (!academicYearId || !classId) throw new ApiError(400, 'Thiếu academicYearId/classId');
    if (status !== 'DRAFT') throw new ApiError(400, 'Lưu bản nháp trước khi duyệt TKB');
    const slots = normalizeSlots(data.slots || []);
    await validateReferences(actor.schoolId, academicYearId, classId, slots);
    return transaction(actor.schoolId, async session => {
      await validateReferences(actor.schoolId, academicYearId, classId, slots, session);
      const filter = { schoolId: actor.schoolId, academicYearId, classId };
      const existing = await persistence.tableFindOne(filter, session);
      if (data.revision !== undefined && data.revision !== (existing?.updatedAt?.toISOString() ?? null)) {
        throw new ApiError(409, 'Thời khóa biểu đã thay đổi; tải lại trước khi lưu');
      }
      const updateDoc = { slots, status, approvedBy: null };
      const plan = data.plan === undefined ? existing?.plan : normalizePlan(data.plan);
      if (data.plan !== undefined) updateDoc.plan = plan;
      await validateAssignments(filter, slots, plan, session);
      await validateReferences(actor.schoolId, academicYearId, classId, plan?.lessons || [], session);
      validatePlan(plan, slots, false);
      await schedule.validateWeekly({ ...filter, _id: existing?._id, slots }, session, true);
      if (effectiveFrom !== undefined) updateDoc.effectiveFrom = effectiveFrom ? new Date(effectiveFrom) : null;
      if (effectiveTo !== undefined) updateDoc.effectiveTo = effectiveTo ? new Date(effectiveTo) : null;
      return persistence.upsertTimetableFindOneAndUpdate(filter, updateDoc, { new: true, upsert: true, runValidators: true, session });
    });
  };
  const approveTimetable = async (actor, id) => {
    if (actor.role !== ROLES.SCHOOL_ADMIN) throw new ApiError(403, 'Chỉ Hiệu trưởng được duyệt TKB');
    const scope = await schoolScope(actor);
    const filter = { ...scope, _id: objectId(id) };
    const existing = await persistence.existingFindOne(filter);
    if (!existing) throw new ApiError(404, 'Không tìm thấy TKB');
    return transaction(existing.schoolId, async session => {
      const table = await persistence.tableFindOne(filter, session);
      if (!table || table.status !== 'DRAFT') throw new ApiError(409, 'TKB đã được duyệt');
      normalizeSlots(table.slots);
      await validateReferences(table.schoolId, table.academicYearId, table.classId, table.slots, session);
      if (table.plan) {
        const { schoolId, classId, academicYearId } = table;
        await validateAssignments({ schoolId, classId, academicYearId }, table.slots, table.plan, session);
        validatePlan(table.plan, table.slots, true);
      }
      await schedule.validateWeekly(table, session);
      table.status = 'APPROVED';
      table.approvedBy = actor._id;
      return persistence.approveTimetableSave(table, { session });
    });
  };
  return { listTimetables, previewTimetable, upsertTimetable, approveTimetable };
  
}

class TimetableService {
  constructor(dependencies) {
    Object.assign(this, createTimetableService(dependencies));
  }
}

module.exports = TimetableService;
