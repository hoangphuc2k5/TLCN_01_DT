function createGradeService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../utils/common/http/api-error.util");
  const { isTransactionUnavailable } = require('../../utils/common/database/transaction-error.util');
  const { getGradeStrategy } = dependencies.services["grade-strategy"];
  const { ROLES } = require("../../config/constants/roles.config");
  const { buildExportScope } = dependencies.services["export-scope"];
  const { academicReferences, scopedDocument } = dependencies.services["write-scope"];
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
  
    return persistence.listGradesFind(filter, {
      populate: 'studentId subjectId classId teacherId',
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
    const linkedScores = (existing?.scores || []).filter(item => item.sourceSubmissionId);
    // Manual grade entry replaces manual columns only; provenance is owned by the sync endpoint.
    const scores = syncSource ? requestedScores : [
      ...requestedScores.filter(item => !item.sourceSubmissionId && !linkedScores.some(linked => String(linked._id) === String(item._id))),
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
    if (scoreItem.sourceSubmissionId !== undefined) throw new ApiError(400, 'Nguồn bài nộp chỉ được ghi qua đồng bộ bài tập');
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
  
  const syncHomeworkScore = async (actor, submissionId, data = {}) => {
    if (![1, 2].includes(data.semester)) throw new ApiError(400, 'Cần chọn học kỳ 1 hoặc 2');
    const initial = await scopedDocument('homework-submission', actor, submissionId);
    // Homework visibility restricts teachers to their own assignments, in addition to grade permissions on the route.
    await dependencies.services.homework.getHomework(actor, initial.homeworkId);
    return withStudentLock(initial.studentId, async session => {
      const submission = await persistence.syncSubmission(initial._id, session);
      if (!submission || submission.status !== 'GRADED') throw new ApiError(409, 'Chỉ đồng bộ bài đã chấm');
      const homework = await persistence.syncHomework(submission.homeworkId, session);
      if (!homework || String(homework.schoolId) !== String(submission.schoolId)) throw new ApiError(409, 'Bài tập không còn hợp lệ');
      if (!Number.isFinite(submission.score) || submission.score < 0 || !Number.isFinite(homework.maxScore) || homework.maxScore <= 0 || submission.score > homework.maxScore) throw new ApiError(409, 'Điểm bài tập không hợp lệ');
      const identity = { schoolId: homework.schoolId, studentId: submission.studentId, subjectId: homework.subjectId, academicYearId: homework.academicYearId };
      const linked = await persistence.syncedGrade({ ...identity, 'scores.sourceSubmissionId': submission._id }, session);
      if (linked && linked.semester !== data.semester) throw new ApiError(409, 'Bài nộp đã được đồng bộ vào học kỳ khác');
      const existing = await persistence.existingFindOne({ ...identity, semester: data.semester }, session);
      if (existing && String(existing.classId) !== String(homework.classId)) throw new ApiError(409, 'Bảng điểm đã bàn giao sang lớp khác; không đồng bộ từ lớp cũ');
      const scores = (existing?.scores || []).map(score => score.toObject());
      const score = Math.round((submission.score / homework.maxScore) * 1000) / 100;
      const previous = scores.find(item => String(item.sourceSubmissionId) === String(submission._id));
      if (previous) {
        previous.score = score;
      } else {
        scores.push({ type: 'QUIZ_15', score, weight: 1, note: `Bài: ${homework.title}`, sourceSubmissionId: submission._id });
      }
      return writeGrade(actor, {
        ...identity, classId: homework.classId, semester: data.semester, scores, strategy: 'weighted',
      }, session, { syncSource: true });
    });
  };

  return { listGrades, upsertGrade, addScore, syncHomeworkScore };
  
}

class GradeService {
  constructor(dependencies) {
    Object.assign(this, createGradeService(dependencies));
  }
}

module.exports = GradeService;
