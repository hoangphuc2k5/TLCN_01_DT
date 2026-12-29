function createGradeService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../utils/common/http/api-error.util");
  const { isTransactionUnavailable } = require('../../utils/common/database/transaction-error.util');
  const { getGradeStrategy } = dependencies.services["grade-strategy"];
  const { ROLES } = require("../../config/constants/roles.config");
  const { USER_DISPLAY_FIELDS } = require('../../config/constants/user-reference.config');
  const { buildExportScope } = dependencies.services["export-scope"];
  const { academicReferences, scopedDocument } = dependencies.services["write-scope"];
  const { parseGradeTarget, linkedScore, assignOralSlots, WEIGHTS } = require('../../utils/common/academics/grade-target.util');
  const requireGradePermission = async actor => {
    const cache = dependencies.services['role-permission-cache'];
    if (!await cache.canAccess(actor.role, 'grades', 'create') || !await cache.canAccess(actor.role, 'grades', 'update')) throw new ApiError(403, 'Không có quyền ghi kết quả vào sổ điểm');
  };
  const validateTarget = async (actor, value) => {
    const target = parseGradeTarget(value);
    if (target) await requireGradePermission(actor);
    return target;
  };
  const validateOralLimit = scores => {
    const oral = scores.filter(item => item.type === 'ORAL');
    if (oral.length > 3) {
      throw new ApiError(400, 'Mỗi học sinh chỉ được có tối đa 3 điểm miệng cho một môn trong một học kỳ');
    }
    const slots = oral.filter(item => item.oralSlot != null).map(item => item.oralSlot);
    if (slots.some(slot => ![1, 2, 3].includes(slot)) || new Set(slots).size !== slots.length) {
      throw new ApiError(400, 'Cột điểm miệng phải từ 1 đến 3 và không được trùng nhau');
    }
  };
  const withStudentLock = async (studentId, work) => {
    try {
      return await persistence.withStudentLockTransaction(async session => {
        const result = await persistence.resultUpdateOne({ _id: studentId }, { $inc: { academicRevision: 1 } }, { session });
        if (!result.matchedCount) throw new ApiError(404, 'Không tìm thấy học sinh');
        return work(session);
      });
    } catch (error) {
      if (isTransactionUnavailable(error)) throw new ApiError(503, 'Cập nhật điểm cần MongoDB replica set để bảo toàn dữ liệu khi chuyển lớp');
      throw error;
    }
  };
  
  const listGrades = async (actor, query = {}) => {
    const { filter } = await buildExportScope(actor, 'grades', query);
    const offset = query.offset === undefined ? 0 : Number(query.offset);
    if (!Number.isSafeInteger(offset) || offset < 0) throw new ApiError(400, 'Vị trí trang điểm không hợp lệ');
  
    return persistence.listGradesFind(filter, {
      populate: [
        { path: 'studentId', select: USER_DISPLAY_FIELDS },
        { path: 'subjectId' }, { path: 'classId' },
        { path: 'teacherId', select: USER_DISPLAY_FIELDS },
      ],
      sort: { createdAt: -1, _id: -1 },
      skip: offset,
      limit: 200,
    });
  };
  
  const writeGrade = async (actor, data, session, { syncSource = false } = {}) => {
    const {
      academicYearId,
      classId,
      subjectId,
      studentId,
      semester = 1,
      scores: requestedScores,
      strategy = 'weighted',
    } = data;
  
    if (!academicYearId || !classId || !subjectId || !studentId || !Array.isArray(requestedScores) || requestedScores.some(item => !item || typeof item !== 'object')) {
      throw new ApiError(400, 'Thiếu thông tin điểm');
    }
  
    const calc = getGradeStrategy(strategy);
    const cls = await academicReferences(actor, data, { historicalStudent: true });
  
    const filter = {
      schoolId: cls.schoolId,
      academicYearId,
      classId,
      subjectId,
      studentId,
      semester,
    };
  
    const existing = await persistence.existingFindOne(filter, session);
    if (Object.hasOwn(data, 'expectedUpdatedAt')) {
      const expected = data.expectedUpdatedAt;
      if ((existing && (!expected || !Number.isFinite(Date.parse(expected)) || existing.updatedAt.getTime() !== Date.parse(expected))) || (!existing && expected !== null)) {
        throw new ApiError(409, 'Bảng điểm đã thay đổi. Tải lại bảng trước khi sửa để tránh ghi đè điểm mới.');
      }
    }
    const linkedScores = (existing?.scores || []).filter(linkedScore);
    // Manual grade entry replaces manual columns only; provenance is owned by the sync endpoint.
    const scores = syncSource ? requestedScores : [
      ...requestedScores.filter(item => !linkedScore(item) && !linkedScores.some(linked => String(linked._id) === String(item._id))),
      ...linkedScores.map(item => item.toObject()),
    ];
    if (!scores.length && !existing) throw new ApiError(400, 'Không có điểm nhập tay hợp lệ');
    validateOralLimit(scores);
    const average = calc.calculateAverage(scores);
    const classification = calc.classify(average);
    if (existing) {
      const updated = await persistence.updatedFindOneAndUpdate({ _id: existing._id, classId: cls._id }, {
        scores,
        average,
        classification,
        teacherId: actor._id,
      }, { new: true, runValidators: true, session });
      if (!updated) throw new ApiError(409, 'Bảng điểm vừa chuyển lớp; tải lại trước khi sửa');
      return updated;
    }
  
    const { classId: _classId, ...identity } = filter;
    if (await persistence.writeGradeFindOne(identity, session)) throw new ApiError(409, 'Bảng điểm môn/học kỳ đang thuộc lớp khác; mở bảng điểm tại lớp đã tiếp nhận');
    const student = await persistence.studentFindById(studentId, session);
    const lastTransfer = [...(student.classHistory || [])].reverse().find(item => String(item.academicYearId) === String(academicYearId) && item.semester === Number(semester));
    if (lastTransfer && String(lastTransfer.toClassId) !== String(cls._id)) throw new ApiError(409, 'Học kỳ đã được bàn giao sang lớp mới');
  
    const [created] = await persistence.writeGradeCreate([{
      ...filter,
      teacherId: actor._id,
      scores,
      average,
      classification,
    }], { session });
    return created;
  };
  
  const upsertGrade = async (actor, data) => {
    await academicReferences(actor, data, { historicalStudent: true });
    return withStudentLock(data.studentId, session => writeGrade(actor, data, session));
  };
  
  const addScore = async (actor, gradeId, scoreItem) => {
    if (['sourceSubmissionId', 'sourceExamId', 'sourceAttemptId'].some(key => scoreItem[key] !== undefined)) throw new ApiError(400, 'Nguồn bài làm chỉ được ghi qua đồng bộ kết quả');
    const initial = await persistence.initialFindById(gradeId);
    if (!initial) throw new ApiError(404, 'Không tìm thấy bảng điểm');
    await academicReferences(actor, initial, { historicalStudent: true });
    return withStudentLock(initial.studentId, session => appendScore(actor, gradeId, scoreItem, session));
  };
  const appendScore = async (actor, gradeId, scoreItem, session) => {
    const grade = await persistence.gradeFindById(gradeId, session);
    if (!grade) throw new ApiError(404, 'Không tìm thấy bảng điểm');
    await academicReferences(actor, grade, { historicalStudent: true });
    if (actor.role !== ROLES.SUPER_ADMIN && String(grade.schoolId) !== String(actor.schoolId)) {
      throw new ApiError(403, 'Ngoài phạm vi');
    }
    validateOralLimit([...grade.scores, scoreItem]);
    grade.scores.push(scoreItem);
    const calc = getGradeStrategy('weighted');
    grade.average = calc.calculateAverage(grade.scores);
    grade.classification = calc.classify(grade.average);
    const updated = await persistence.updatedFindOneAndUpdate2({ _id: grade._id, classId: grade.classId, updatedAt: grade.updatedAt }, {
      $set: { scores: grade.scores, average: grade.average, classification: grade.classification },
    }, { new: true, runValidators: true, session });
    if (!updated) throw new ApiError(409, 'Bảng điểm vừa thay đổi; tải lại trước khi thêm điểm');
    return updated;
  };
  
  const trackedSync = async (actor, kind, source, work, { deferPermission = false } = {}) => {
    try {
      return await withStudentLock(source.studentId, async session => {
        if (!deferPermission) await requireGradePermission(actor);
        const grade = await work(session);
        if (grade) await persistence.markGradeSync(kind, source._id, { gradeSyncStatus: 'SYNCED', gradeSyncError: '' }, session);
        return grade;
      });
    } catch (error) {
      await persistence.markGradeSync(kind, source._id, { gradeSyncStatus: 'FAILED', gradeSyncError: error.isOperational ? error.message.slice(0, 1000) : 'Không ghi được điểm. Vui lòng thử lại.' });
      throw error;
    }
  };
  const writeSourceScore = async (actor, { identity, classId, target, sourceKey, sourceId, score, note, fields = {}, targeted, session }) => {
    const linked = await persistence.syncedGrade({ ...identity, [`scores.${sourceKey}`]: sourceId }, session);
    if (linked && linked.semester !== target.semester) throw new ApiError(409, 'Bài làm đã được đồng bộ vào học kỳ khác');
    const existing = await persistence.existingFindOne({ ...identity, semester: target.semester }, session);
    if (existing && String(existing.classId) !== String(classId)) throw new ApiError(409, 'Bảng điểm đã bàn giao sang lớp khác; không đồng bộ từ lớp cũ');
    const scores = (existing?.scores || []).map(item => item.toObject());
    const previous = scores.find(item => String(item[sourceKey]) === String(sourceId));
    if (targeted) {
      assignOralSlots(scores);
      if (previous && (previous.type !== target.type || (target.type === 'ORAL' && previous.oralSlot !== target.oralSlot))) throw new ApiError(409, 'Bài làm đã được ghi vào cột điểm khác');
      const occupied = scores.some(item => item !== previous && item.type === target.type && (target.type !== 'ORAL' || item.oralSlot === target.oralSlot));
      if (occupied) throw new ApiError(409, 'Cột điểm đã có điểm khác. Hệ thống không tự ghi đè; hãy kiểm tra sổ điểm.');
    }
    const values = { type: target.type, weight: WEIGHTS[target.type], score, note, [sourceKey]: sourceId, ...fields, ...(targeted ? { targeted: true } : {}), ...(target.type === 'ORAL' ? { oralSlot: target.oralSlot } : {}) };
    if (previous) Object.assign(previous, values); else scores.push(values);
    return writeGrade(actor, { ...identity, classId, semester: target.semester, scores, strategy: 'weighted' }, session, { syncSource: true });
  };
  const syncHomeworkScore = async (actor, submissionId, data = {}, { refreshExisting = false } = {}) => {
    const initial = await scopedDocument('homework-submission', actor, submissionId);
    // Homework visibility restricts teachers to their own assignments, in addition to grade permissions on the route.
    const homeworkBefore = await dependencies.services.homework.getHomework(actor, initial.homeworkId);
    const target = homeworkBefore.gradeTarget ? parseGradeTarget(homeworkBefore.gradeTarget) : refreshExisting ? null : parseGradeTarget({ semester: data.semester, type: 'QUIZ_15' });
    if (homeworkBefore.gradeTarget && data.semester !== undefined && data.semester !== target.semester) throw new ApiError(400, 'Học kỳ phải khớp cấu hình bài tập');
    return trackedSync(actor, 'homework-submission', initial, async session => {
      const submission = await persistence.syncSubmission(initial._id, session);
      if (!submission || submission.status !== 'GRADED') throw new ApiError(409, 'Chỉ đồng bộ bài đã chấm');
      const homework = await persistence.syncHomework(submission.homeworkId, session);
      if (!homework || String(homework.schoolId) !== String(submission.schoolId)) throw new ApiError(409, 'Bài tập không còn hợp lệ');
      if (!Number.isFinite(submission.score) || submission.score < 0 || !Number.isFinite(homework.maxScore) || homework.maxScore <= 0 || submission.score > homework.maxScore) throw new ApiError(409, 'Điểm bài tập không hợp lệ');
      const identity = { schoolId: homework.schoolId, studentId: submission.studentId, subjectId: homework.subjectId, academicYearId: homework.academicYearId };
      let receiver = target;
      if (!receiver) {
        // A score manually linked before regrading must keep its original semester.
        const linked = await persistence.syncedGrade({ ...identity, 'scores.sourceSubmissionId': submission._id }, session);
        if (!linked) return null;
        await requireGradePermission(actor);
        receiver = parseGradeTarget({ semester: linked.semester, type: 'QUIZ_15' });
      }
      const score = Math.round((submission.score / homework.maxScore) * 1000) / 100;
      return writeSourceScore(actor, { identity, classId: homework.classId, target: receiver, score, sourceKey: 'sourceSubmissionId', sourceId: submission._id, note: `Bài tập: ${homework.title}`, targeted: !!homework.gradeTarget, session });
    }, { deferPermission: !target });
  };
  const syncExamScore = async (actor, attemptId) => {
    const initial = await scopedDocument('exam-attempt', actor, attemptId);
    await dependencies.services.exam.getExam(actor, initial.examId);
    return trackedSync(actor, 'exam-attempt', initial, async session => {
      const exam = await persistence.syncExam(initial.examId, session);
      const requested = await persistence.syncAttempt(initial._id, session);
      if (!exam?.gradeTarget) throw new ApiError(400, 'Đề chưa chọn cột ghi vào sổ điểm');
      if (!exam.showResults) throw new ApiError(409, 'Chỉ ghi sổ điểm sau khi công bố kết quả');
      if (!requested || requested.pendingManualGrading || !['SUBMITTED', 'GRADED'].includes(requested.status)) throw new ApiError(409, 'Bài chưa hoàn tất chấm điểm');
      const target = parseGradeTarget(exam.gradeTarget);
      const attempt = await persistence.latestReadyAttempt(exam._id, initial.studentId, session);
      if (!attempt || String(attempt.schoolId) !== String(exam.schoolId) || !Number.isFinite(attempt.score) || !Number.isFinite(attempt.maxScore) || attempt.maxScore <= 0 || attempt.score < 0 || attempt.score > attempt.maxScore) throw new ApiError(409, 'Kết quả bài kiểm tra không hợp lệ');
      const cls = await academicReferences(actor, { classId: exam.classId, academicYearId: exam.academicYearId || undefined, subjectId: exam.subjectId, studentId: initial.studentId }, { historicalStudent: true, expectedSchoolId: exam.schoolId });
      const identity = { schoolId: exam.schoolId, classId: cls._id, academicYearId: cls.academicYearId, subjectId: exam.subjectId, studentId: initial.studentId };
      const { classId, ...gradeIdentity } = identity;
      return writeSourceScore(actor, { identity: gradeIdentity, classId, target, score: Math.round(attempt.score / attempt.maxScore * 1000) / 100, sourceKey: 'sourceExamId', sourceId: exam._id, fields: { sourceAttemptId: attempt._id }, note: `Kiểm tra: ${exam.title}`, targeted: true, session });
    });
  };

  return { listGrades, upsertGrade, addScore, syncHomeworkScore, syncExamScore, validateTarget };
  
}

class GradeService {
  constructor(dependencies) {
    Object.assign(this, createGradeService(dependencies));
  }
}

module.exports = GradeService;
