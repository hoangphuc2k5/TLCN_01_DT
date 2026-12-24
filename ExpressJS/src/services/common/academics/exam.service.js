function createExamService(dependencies) {
  const persistence = dependencies.persistence;
  const ApiError = require("../../../utils/common/http/api-error.util");
  const ExamAttempt = "exam-attempt";
  const { ROLES } = require("../../../config/constants/roles.config");
  const { schoolScope, personalStudentIds, teacherClassScope, objectId } = dependencies.services["data-scope"];
  const { scopedDocument, academicReferences, targetSchool, reference, pick } = dependencies.services["write-scope"];
  const Subject = "subject";
  const cache = dependencies.services["role-permission-cache"];
  const { randomInt } = require('node:crypto');
  const { isTransactionUnavailable } = require('../../../utils/common/database/transaction-error.util');
  const { correctQuestions, regradeAnswers } = require('../../../utils/common/academics/exam-answer-correction.util');
  const {
    gradeAnswers,
    validateExamSections,
    validateExamQuestions,
    validatePublishTotal,
    roundScore,
  } = require('../../../utils/common/academics/exam-question.util');
  
  const MIN_DURATION_MINUTES = 1;
  const MAX_DURATION_MINUTES = 24 * 60;
  const MIN_ATTEMPTS = 1;
  const MAX_ATTEMPTS = 10;
  
  const personalActor = actor => [ROLES.STUDENT, ROLES.PARENT].includes(actor.role);
  const applyQuery = (filter, query = {}) => {
    for (const key of ['classId', 'subjectId', 'academicYearId']) {
      if (query[key]) filter[key] = objectId(query[key], key);
    }
    if (query.activityType && !['ALL', 'EXAM', 'HOMEWORK'].includes(query.activityType)) throw new ApiError(400, 'Loại hoạt động không hợp lệ');
    if (query.activityType === 'HOMEWORK') filter.activityType = 'HOMEWORK';
    if (query.activityType === 'EXAM') filter.activityType = { $ne: 'HOMEWORK' };
    return filter;
  };

  const validateSchedule = (data) => {
    const startAt = data.startAt ? new Date(data.startAt) : null;
    const endAt = data.endAt ? new Date(data.endAt) : null;
    if ((startAt && !Number.isFinite(startAt.getTime())) || (endAt && !Number.isFinite(endAt.getTime())) || (startAt && endAt && startAt >= endAt)) {
      throw new ApiError(400, 'Thời gian bắt đầu và kết thúc không hợp lệ');
    }
    if (data.status === 'PUBLISHED' && data.scheduleRequired && (!startAt || !endAt)) throw new ApiError(400, 'Cần chọn thời gian bắt đầu và kết thúc trước khi công bố');
  };
  const questionsAvailable = exam => (!exam.startAt || new Date(exam.startAt) <= new Date());
  const examScope = async (actor) => {
    const filters = [await schoolScope(actor), await teacherClassScope(actor, 'exams')];
    const ids = await personalStudentIds(actor);
    if (ids !== null) {
      const students = await persistence.studentsFind({ _id: { $in: ids } });
      filters.push({ $or: [{ classId: null }, { classId: { $in: students.map(s => s.classId).filter(Boolean) } }], status: { $in: ['PUBLISHED', 'CLOSED'] } });
    }
    return { $and: filters };
  };
  const examDocument = async (actor, id, includeCorrections = false) => {
    const exam = await persistence.examFindOne({ ...await examScope(actor), _id: objectId(id) }, includeCorrections);
    if (!exam) throw new ApiError(404, 'Không tìm thấy đề trong phạm vi');
    return exam;
  };
  const validateExamRefs = async (actor, data, schoolId) => {
    if ([ROLES.SUBJECT_TEACHER, ROLES.HOMEROOM_TEACHER].includes(actor.role) && !data.classId) throw new ApiError(400, 'Giáo viên cần chọn lớp được phân công');
    const classroom = data.classId ? await academicReferences(actor, data, { expectedSchoolId: schoolId }) : null;
    if (data.subjectId) await reference(Subject, data.subjectId, schoolId);
    return classroom;
  };
  
  const validateExamSettings = (data) => {
    if (data.durationMinutes !== undefined && (!Number.isInteger(data.durationMinutes) || data.durationMinutes < MIN_DURATION_MINUTES || data.durationMinutes > MAX_DURATION_MINUTES)) {
      throw new ApiError(400, `Thời lượng phải là số nguyên từ ${MIN_DURATION_MINUTES} đến ${MAX_DURATION_MINUTES} phút`);
    }
    if (data.maxAttempts !== undefined && (!Number.isInteger(data.maxAttempts) || data.maxAttempts < MIN_ATTEMPTS || data.maxAttempts > MAX_ATTEMPTS)) {
      throw new ApiError(400, `Số lượt làm bài phải là số nguyên từ ${MIN_ATTEMPTS} đến ${MAX_ATTEMPTS}`);
    }
  };
  
  const shuffle = (items) => {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };

  const buildQuestionOrder = (exam) => {
    const questions = [...(exam.questions || [])];
    const sections = [...(exam.sections || [])].sort((a, b) => a.order - b.order);
    if (!sections.length) {
      const ordered = questions.sort((a, b) => (a.order || 0) - (b.order || 0));
      return (exam.shuffleQuestions ? shuffle(ordered) : ordered).map(question => question._id);
    }
    const bySection = new Map(sections.map(s => [s.key, []]));
    const unsectioned = [];
    for (const q of questions) {
      const bucket = bySection.get(q.sectionKey);
      if (bucket) bucket.push(q);
      else unsectioned.push(q);
    }
    const sortByOrder = (a, b) => (a.order || 0) - (b.order || 0);
    const groups = sections.map(s => bySection.get(s.key).sort(sortByOrder));
    unsectioned.sort(sortByOrder);
    return [...groups, unsectioned].flatMap(group => (exam.shuffleQuestions ? shuffle(group) : group).map(question => question._id));
  };
  
  const attemptDeadline = (attempt, exam) => attempt.expiresAt || new Date(new Date(attempt.startedAt).getTime() + (exam.durationMinutes || 45) * 60 * 1000);
  const syncReadyAttempt = async (attempt, exam, gradingActor) => {
    if (!attempt || !exam.gradeTarget || !exam.showResults || attempt.pendingManualGrading || !['SUBMITTED', 'GRADED'].includes(attempt.status)) return attempt;
    try {
      const owner = gradingActor || await persistence.gradeSyncOwner(exam.createdBy, exam.schoolId);
      if (!owner) throw new ApiError(409, 'Người tạo đề không còn hoạt động; cần giáo viên có quyền thử ghi điểm lại');
      await dependencies.services.grade.syncExamScore(owner, attempt._id);
      attempt.gradeSyncStatus = 'SYNCED'; attempt.gradeSyncError = '';
    } catch (error) {
      attempt.gradeSyncStatus = 'FAILED';
      attempt.gradeSyncError = error.isOperational ? error.message.slice(0, 1000) : 'Không ghi được điểm. Vui lòng thử lại.';
      await persistence.markAttemptGradeSync(attempt._id, { gradeSyncStatus: attempt.gradeSyncStatus, gradeSyncError: attempt.gradeSyncError });
    }
    return attempt;
  };
  
  // Submission and answer correction acquire the same exam document in a transaction.
  // Standalone deployments can still submit legacy exams; atomic answer correction requires a replica set.
  const finalizeAttempt = async (attempt, exam, providedAnswers, now, timeoutOnly = false) => {
    const work = async session => {
      const currentExam = session ? await persistence.lockExamForScoring(exam._id, session) : exam;
      const current = session ? await persistence.attemptForScoring(attempt._id, session) : attempt;
      if (!currentExam || !current) throw new ApiError(404, 'Không tìm thấy bài làm hoặc đề');
      if (current.status !== 'IN_PROGRESS') return { attempt: current, exam: currentExam, finalized: false };
      const timedOut = attemptDeadline(current, currentExam) <= now;
      if (timeoutOnly && !timedOut) return { attempt: current, exam: currentExam, finalized: false };
      const answers = timedOut ? (current.answers || []).map(answer => answer.toObject ? answer.toObject() : answer) : validateAttemptAnswers(currentExam, providedAnswers);
      const { graded, score, pendingManualGrading } = gradeAnswers(currentExam, answers);
      const saved = await persistence.savedFindOneAndUpdate(
        { _id: current._id, status: 'IN_PROGRESS', studentId: current.studentId },
        { answers: graded, score, pendingManualGrading, status: 'SUBMITTED', submittedAt: now, autoSubmitted: timedOut, submissionReason: timedOut ? 'TIMEOUT' : 'MANUAL', answerRevision: currentExam.answerRevision || 0 },
        { new: true, runValidators: true, ...(session ? { session } : {}) }
      );
      return { attempt: saved, exam: currentExam, finalized: !!saved };
    };
    let result;
    try { result = await persistence.scoringTransaction(work); }
    catch (error) {
      if (!isTransactionUnavailable(error)) throw error;
      result = await work(null);
    }
    if (result.finalized) await syncReadyAttempt(result.attempt, result.exam);
    return result;
  };
  const expireAttempt = async (attempt, exam, now = new Date()) => {
    if (attempt.status !== 'IN_PROGRESS' || attemptDeadline(attempt, exam) > now) return attempt;
    return (await finalizeAttempt(attempt, exam, [], now, true)).attempt || attempt;
  };
  const validateAttemptAnswers = (exam, answers) => {
    if (!Array.isArray(answers)) throw new ApiError(400, 'answers phải là danh sách');
    const questionById = new Map((exam.questions || []).map(q => [String(q._id), q]));
    const questionIds = new Set();
    return answers.map(answer => {
      const qid = String(answer?.questionId || '');
      const question = questionById.get(qid);
      if (!qid || questionIds.has(qid) || !question) {
        throw new ApiError(400, 'Câu trả lời bị trùng hoặc không thuộc đề');
      }
      questionIds.add(qid);
      const safe = { questionId: answer.questionId };
      if (question.type === 'MCQ') {
        const answerKey = answer.answerKey || '';
        if (answerKey && !(question.options || []).some(option => option.key === answerKey)) throw new ApiError(400, 'Đáp án trắc nghiệm không hợp lệ');
        safe.answerKey = answerKey;
      } else if (question.type === 'MCQ_MULTI') {
        const answerKeys = answer.answerKeys || [];
        if (!Array.isArray(answerKeys) || new Set(answerKeys).size !== answerKeys.length || answerKeys.some(key => !(question.options || []).some(option => option.key === key))) throw new ApiError(400, 'Danh sách đáp án không hợp lệ');
        safe.answerKeys = answerKeys;
      } else if (question.type === 'TRUE_FALSE_4') {
        const answerFlags = answer.answerFlags || [];
        if (!Array.isArray(answerFlags) || answerFlags.length > 4 || answerFlags.some(value => value !== null && typeof value !== 'boolean')) throw new ApiError(400, 'Câu Đúng/Sai cần tối đa 4 lựa chọn Đúng/Sai');
        safe.answerFlags = answerFlags;
      } else {
        const answerText = answer.answerText || '';
        if (typeof answerText !== 'string' || answerText.length > 20000) throw new ApiError(400, 'Câu trả lời văn bản không hợp lệ');
        safe.answerText = answerText;
      }
      return safe;
    });
  };
  const presentAttempt = (actor, attempt, showResults) => {
    const result = attempt.toObject ? attempt.toObject() : attempt;
    if (personalActor(actor)) delete result.regradeHistory;
    const rawScore = result.score;
    const hasPendingManual = Number(result.pendingManualGrading || 0) > 0;
    result.scoreOutOfTen = rawScore == null || !result.maxScore || hasPendingManual ? null : roundScore((rawScore / result.maxScore) * 10);
    if (personalActor(actor) && (!showResults || hasPendingManual)) {
      result.score = null;
      result.scoreOutOfTen = null;
      result.answers = (result.answers || []).map(a => pick(a, ['questionId', 'answerKey', 'answerKeys', 'answerFlags', 'answerText']));
    }
    return result;
  };
  
  const listExams = async (actor, query = {}) => {
    const filter = await examScope(actor);
    applyQuery(filter, query);
    if (query.status) filter.status = query.status;
    const rows = await persistence.listExamsFind(filter, personalActor(actor) || !(await cache.canAccess(actor.role, 'exams', 'update')) ? '-questions.correctKey -questions.correctKeys -questions.acceptedAnswers -questions.statements.correctAnswer' : '', { createdAt: -1 });
    if (!personalActor(actor)) return rows;
    return rows.map(row => {
      if (questionsAvailable(row)) return row;
      const result = row.toObject ? row.toObject() : { ...row };
      result.questionCount = result.questions?.length || 0;
      result.questions = [];
      return result;
    });
  };
  
  const getExam = async (actor, id) => {
    const canEdit = !personalActor(actor) && await cache.canAccess(actor.role, 'exams', 'update');
    const exam = await examDocument(actor, id, canEdit);
    await persistence.getExamPopulate(exam, [{ path: 'subjectId', select: 'name' }, { path: 'classId', select: 'name' }, ...(canEdit ? [{ path: 'answerCorrections.correctedBy', select: 'name code' }] : [])]);
    if (!exam) throw new ApiError(404, 'Không tìm thấy đề thi');
    if (!canEdit) {
      const obj = exam.toObject();
      delete obj.answerCorrections;
      obj.questionCount = (obj.questions || []).length;
      if (!questionsAvailable(exam)) { obj.questions = []; return obj; }
      obj.questions = (obj.questions || []).map((q) => {
        const { correctKey: _correctKey, correctKeys: _correctKeys, acceptedAnswers: _acceptedAnswers, ...rest } = q;
        rest.statements = (rest.statements || []).map(({ correctAnswer: _correctAnswer, ...statement }) => statement);
        return rest;
      });
      return obj;
    }
    return exam;
  };
  
  const createExam = async (actor, data) => {
    if (!data.title) throw new ApiError(400, 'Thiếu tiêu đề');
    validateExamSettings(data);
    if (data.activityType !== undefined && !['EXAM', 'HOMEWORK'].includes(data.activityType)) throw new ApiError(400, 'Loại hoạt động không hợp lệ');
    validateSchedule({ ...data, scheduleRequired: data.activityType !== undefined });
    if (data.template !== undefined && !['CUSTOM', 'THPT_2025'].includes(data.template)) throw new ApiError(400, 'Mẫu đề không hợp lệ');
    const sectionsError = validateExamSections(data.sections);
    if (sectionsError) throw new ApiError(400, sectionsError);
    const questionsError = validateExamQuestions(data.questions || [], data.sections || []);
    if (questionsError) throw new ApiError(400, questionsError);
    if (data.status === 'PUBLISHED') {
      if (!(data.questions || []).length) throw new ApiError(400, 'Đề thi cần ít nhất một câu hỏi trước khi mở');
      const totalError = validatePublishTotal(data, data.questions || []);
      if (totalError) throw new ApiError(400, totalError);
    }
    const schoolId = await targetSchool(actor, data.schoolId);
    const classroom = await validateExamRefs(actor, data, schoolId);
    const gradeTarget = await dependencies.services.grade.validateTarget(actor, data.gradeTarget);
    if (gradeTarget && (!data.classId || !data.subjectId)) throw new ApiError(400, 'Cần chọn lớp và môn để ghi kết quả vào sổ điểm');
    return persistence.createExamCreate({
      schoolId,
      title: data.title,
      activityType: data.activityType || 'EXAM',
      scheduleRequired: data.activityType !== undefined,
      template: data.template || 'CUSTOM',
      sections: data.sections || [],
      subjectId: data.subjectId || null,
      classId: data.classId || null,
      academicYearId: classroom?.academicYearId || null,
      createdBy: actor._id,
      startAt: data.startAt || null,
      endAt: data.endAt || null,
      durationMinutes: data.durationMinutes === undefined ? 45 : data.durationMinutes,
      maxAttempts: data.maxAttempts === undefined ? 1 : data.maxAttempts,
      shuffleQuestions: !!data.shuffleQuestions,
      showResults: data.showResults !== false,
      gradeTarget,
      questions: data.questions || [],
      status: data.status || 'DRAFT',
    });
  };
  
  const updateExam = async (actor, id, data) => {
    const exam = await examDocument(actor, id);
    if (!exam) throw new ApiError(404, 'Không tìm thấy đề thi');
    if (String(exam.schoolId) !== String(actor.schoolId) && actor.role !== ROLES.SUPER_ADMIN) {
      throw new ApiError(403, 'Ngoài phạm vi');
    }
    const allowed = [
      'title',
      'template',
      'sections',
      'subjectId',
      'classId',
      'startAt',
      'endAt',
      'durationMinutes',
      'maxAttempts',
      'shuffleQuestions',
      'showResults',
      'gradeTarget',
      'questions',
      'status',
    ];
    validateExamSettings(data);
    const updated = { ...exam.toObject(), ...pick(data, allowed) };
    validateSchedule(updated);
    if (exam.scheduleRequired && exam.status !== 'DRAFT' && allowed.some(key => !['status', 'showResults'].includes(key) && data[key] !== undefined)) throw new ApiError(409, 'Chỉ sửa nội dung hoạt động khi còn nháp');
    if (exam.scheduleRequired && exam.status !== 'DRAFT' && data.status === 'DRAFT') throw new ApiError(409, 'Hoạt động đã công bố');
    if (exam.answerRevision && exam.status !== 'DRAFT' && (data.questions !== undefined || data.status === 'DRAFT')) throw new ApiError(409, 'Dùng chức năng sửa đáp án cho đề đã chấm lại');
    if (data.classId !== undefined && String(data.classId) !== String(exam.classId)) updated.academicYearId = undefined;
    const gradeTarget = await dependencies.services.grade.validateTarget(actor, updated.gradeTarget);
    if (gradeTarget && (!updated.classId || !updated.subjectId)) throw new ApiError(400, 'Cần chọn lớp và môn để ghi kết quả vào sổ điểm');
    if (['gradeTarget', 'classId', 'subjectId'].some(key => data[key] !== undefined) && await persistence.updateExamExists({ examId: exam._id })) throw new ApiError(409, 'Không đổi cột điểm, lớp hoặc môn khi đã có bài làm');
    if (!['CUSTOM', 'THPT_2025'].includes(updated.template)) throw new ApiError(400, 'Mẫu đề không hợp lệ');
    const shouldValidateQuestions = data.questions !== undefined || data.sections !== undefined || data.template !== undefined || data.status === 'PUBLISHED';
    if (shouldValidateQuestions) {
      const sectionsError = validateExamSections(updated.sections);
      if (sectionsError) throw new ApiError(400, sectionsError);
      const questionsError = validateExamQuestions(updated.questions || [], updated.sections || []);
      if (questionsError) throw new ApiError(400, questionsError);
    }
    if (updated.status === 'PUBLISHED') {
      if (!(updated.questions || []).length) throw new ApiError(400, 'Đề thi cần ít nhất một câu hỏi trước khi mở');
      const totalError = validatePublishTotal(updated, updated.questions || []);
      if (totalError) throw new ApiError(400, totalError);
    }
    const classroom = await validateExamRefs(actor, updated, exam.schoolId);
    if (data.questions !== undefined && await persistence.updateExamExists({ examId: exam._id })) throw new ApiError(409, 'Không sửa câu hỏi khi đã có bài làm');
    for (const key of allowed) {
      if (data[key] !== undefined) exam[key] = data[key];
    }
    exam.academicYearId = classroom?.academicYearId || null;
    await persistence.updateExamSave(exam);
    if (data.showResults === true && exam.gradeTarget) {
      const seenStudents = new Set();
      for (const attempt of await persistence.readyAttemptsForSync(exam._id)) {
        if (seenStudents.has(String(attempt.studentId))) continue;
        seenStudents.add(String(attempt.studentId));
        await syncReadyAttempt(attempt, exam);
      }
    }
    return exam;
  };
  
  const syncCorrectedExam = async (actor, exam) => {
    const ready = await persistence.readyAttemptsForSync(exam._id);
    const latest = new Map();
    for (const attempt of ready) if (!latest.has(String(attempt.studentId))) latest.set(String(attempt.studentId), attempt);
    const summary = { eligibleStudents: latest.size, syncedStudents: 0, failed: [], syncStatus: 'SYNCED' };
    if (!exam.gradeTarget) return { ...summary, syncStatus: 'NO_TARGET' };
    if (!exam.showResults) return { ...summary, syncStatus: 'WAITING_PUBLICATION' };
    const canWrite = await cache.canAccess(actor.role, 'grades', 'create') && await cache.canAccess(actor.role, 'grades', 'update');
    for (const attempt of latest.values()) {
      await syncReadyAttempt(attempt, exam, canWrite ? actor : undefined);
      if (attempt.gradeSyncStatus === 'SYNCED') summary.syncedStudents += 1;
      else summary.failed.push({ studentId: attempt.studentId, attemptId: attempt._id, error: attempt.gradeSyncError || 'Chưa ghi được điểm' });
    }
    if (summary.failed.length) summary.syncStatus = 'FAILED';
    return summary;
  };

  const correctAnswers = async (actor, id, data = {}) => {
    if (personalActor(actor) || !await cache.canAccess(actor.role, 'exams', 'update')) throw new ApiError(403, 'Không có quyền sửa đáp án');
    if (Object.keys(data).some(key => !['expectedRevision', 'changes', 'reason', 'gradeTarget', 'retrySync'].includes(key))) throw new ApiError(400, 'Chỉ được sửa đáp án và chọn cột điểm khi chưa có cấu hình');
    if (!Number.isInteger(data.expectedRevision) || data.expectedRevision < 0) throw new ApiError(400, 'Thiếu phiên bản đáp án');
    if (data.reason !== undefined && (typeof data.reason !== 'string' || data.reason.length > 500)) throw new ApiError(400, 'Lý do sửa đáp án không hợp lệ');
    const original = await examDocument(actor, id, true);
    await validateExamRefs(actor, original, original.schoolId);
    if (!['PUBLISHED', 'CLOSED'].includes(original.status)) throw new ApiError(409, 'Chỉ chấm lại đề đã công bố');
    if ((original.answerRevision || 0) !== data.expectedRevision) throw new ApiError(409, 'Đáp án đã được sửa. Vui lòng tải lại đề');
    if (data.retrySync === true) {
      if (data.gradeTarget !== undefined || data.changes?.length) throw new ApiError(400, 'Thử ghi lại điểm không thay đổi đáp án');
      return { revision: original.answerRevision || 0, ...(await syncCorrectedExam(actor, original)) };
    }
    let corrected;
    try {
      corrected = await persistence.scoringTransaction(async session => {
        const exam = await persistence.lockExamForScoring(original._id, session, true);
        if (!exam || !['PUBLISHED', 'CLOSED'].includes(exam.status) || (exam.answerRevision || 0) !== data.expectedRevision) throw new ApiError(409, 'Đề vừa thay đổi. Vui lòng tải lại');
        await validateExamRefs(actor, exam, exam.schoolId);
        const changes = correctQuestions(exam, data.changes || []);
        let gradeTargetAdded = null;
        if (data.gradeTarget !== undefined && data.gradeTarget !== null) {
          if (exam.gradeTarget) throw new ApiError(409, 'Đề đã có cột điểm được cấu hình');
          if (!exam.classId || !exam.subjectId) throw new ApiError(400, 'Cần chọn lớp và môn trước khi ghi sổ điểm');
          gradeTargetAdded = await dependencies.services.grade.validateTarget(actor, data.gradeTarget);
          exam.gradeTarget = gradeTargetAdded;
        }
        if (!changes.length && !gradeTargetAdded) throw new ApiError(400, 'Chưa có đáp án hoặc cột điểm nào thay đổi');
        const revision = (exam.answerRevision || 0) + 1;
        const correctedAt = new Date();
        const attempts = await persistence.submittedAttempts(exam._id, session);
        let changedScoreCount = 0;
        const operations = attempts.map(attempt => {
          const result = regradeAnswers(exam, attempt);
          if (result.score !== attempt.score) changedScoreCount += 1;
          const update = { ...result, answerRevision: revision };
          if (exam.gradeTarget || attempt.gradeSyncStatus === 'SYNCED') {
            update.gradeSyncStatus = 'NOT_REQUESTED';
            update.gradeSyncError = '';
          }
          if (result.pendingManualGrading) update.status = 'SUBMITTED';
          return { updateOne: { filter: { _id: attempt._id }, update: {
            $set: update,
            $push: { regradeHistory: { revision, correctedAt, previousScore: attempt.score, newScore: result.score } },
          } } };
        });
        if (operations.length) await persistence.writeRegradedAttempts(operations, session);
        exam.answerRevision = revision;
        exam.answerCorrections.push({ revision, correctedAt, correctedBy: actor._id, reason: String(data.reason || '').trim(), changes, gradeTargetAdded, submittedCount: attempts.length, changedScoreCount });
        await persistence.saveCorrectedExam(exam, session);
        return { exam, revision, submittedCount: attempts.length, changedScoreCount, pendingManualCount: operations.filter(operation => operation.updateOne.update.$set.pendingManualGrading > 0).length };
      });
    } catch (error) {
      if (isTransactionUnavailable(error)) throw new ApiError(503, 'Chấm lại toàn bộ cần MongoDB replica set để lưu đề và bài làm nhất quán');
      throw error;
    }
    const { exam, ...summary } = corrected;
    return { ...summary, ...(await syncCorrectedExam(actor, exam)) };
  };

  const deleteExam = async (actor, id) => {
    const exam = await examDocument(actor, id);
    await validateExamRefs(actor, exam, exam.schoolId);
    if (exam.status !== 'DRAFT' || await persistence.updateExamExists({ examId: exam._id })) throw new ApiError(409, 'Chỉ xóa được đề nháp chưa có bài làm');
    const removed = await persistence.deleteDraft({ _id: exam._id, status: 'DRAFT' });
    if (!removed.deletedCount) throw new ApiError(409, 'Đề đã thay đổi trạng thái');
    return true;
  };

  const startAttempt = async (actor, examId) => {
    if (actor.role !== ROLES.STUDENT) throw new ApiError(403, 'Chỉ học sinh được làm bài');
    const exam = await examDocument(actor, examId);
    if (!exam || exam.status !== 'PUBLISHED') throw new ApiError(400, 'Đề chưa mở');
    const now = new Date();
    if ((exam.startAt && now < exam.startAt) || (exam.endAt && now > exam.endAt)) throw new ApiError(400, 'Ngoài thời gian mở đề');
    const active = await persistence.activeFindOne({ examId, studentId: actor._id, status: 'IN_PROGRESS' }, { attemptNumber: -1 });
    if (active) {
      const refreshed = await expireAttempt(active, exam, now);
      if (refreshed?.status === 'IN_PROGRESS') return refreshed;
    }
    const count = await persistence.countCountDocuments({ examId, studentId: actor._id });
    if (count >= exam.maxAttempts) throw new ApiError(400, 'Đã hết lượt làm bài');
  
    const durationDeadline = new Date(now.getTime() + (exam.durationMinutes || 45) * 60 * 1000);
    const expiresAt = exam.activityType === 'HOMEWORK' && exam.endAt ? exam.endAt : exam.endAt && exam.endAt < durationDeadline ? exam.endAt : durationDeadline;
    const questionOrder = buildQuestionOrder(exam);
    try { return await persistence.startAttemptCreate({
      schoolId: exam.schoolId,
      examId,
      studentId: actor._id,
      attemptNumber: count + 1,
      maxScore: (exam.questions || []).reduce((s, q) => s + (q.points || 1), 0),
      status: 'IN_PROGRESS',
      expiresAt,
      questionOrder,
      answerRevision: exam.answerRevision || 0,
    }); } catch (error) {
      if (error.code === 11000) throw new ApiError(409, 'Lượt làm bài đã được tạo');
      throw error;
    }
  };
  
  const submitAttempt = async (actor, attemptId, answers = []) => {
    const attempt = await scopedDocument(ExamAttempt, actor, attemptId);
    if (!attempt) throw new ApiError(404, 'Không tìm thấy bài làm');
    if (actor.role !== ROLES.STUDENT || String(attempt.studentId) !== String(actor._id)) {
      throw new ApiError(403, 'Không phải bài của bạn');
    }
    if (attempt.status !== 'IN_PROGRESS') throw new ApiError(400, 'Bài đã nộp');
  
    const exam = await examDocument(actor, attempt.examId);
    const result = await finalizeAttempt(attempt, exam, answers, new Date());
    if (!result.finalized) throw new ApiError(409, 'Bài đã được nộp');
    return presentAttempt(actor, result.attempt, result.exam.showResults);
  };
  
  const saveDraft = async (actor, attemptId, answers = [], markedQuestionIds) => {
    const attempt = await scopedDocument(ExamAttempt, actor, attemptId);
    if (actor.role !== ROLES.STUDENT || String(attempt.studentId) !== String(actor._id)) throw new ApiError(403, 'Không phải bài của bạn');
    if (attempt.status !== 'IN_PROGRESS') throw new ApiError(409, 'Bài đã nộp');
    const exam = await examDocument(actor, attempt.examId);
    if (attemptDeadline(attempt, exam) <= new Date()) {
      await expireAttempt(attempt, exam);
      throw new ApiError(409, 'Bài đã hết thời gian');
    }
    const safeAnswers = validateAttemptAnswers(exam, answers);
    const changes = { answers: safeAnswers };
    if (markedQuestionIds !== undefined) {
      const allowed = new Set((exam.questions || []).map(question => String(question._id)));
      if (!Array.isArray(markedQuestionIds) || new Set(markedQuestionIds).size !== markedQuestionIds.length || markedQuestionIds.some(id => typeof id !== 'string' || !allowed.has(id))) {
        throw new ApiError(400, 'Câu đánh dấu không thuộc đề hoặc bị trùng');
      }
      changes.markedQuestionIds = markedQuestionIds;
    }
    const saved = await persistence.savedFindOneAndUpdate2({ _id: attempt._id, status: 'IN_PROGRESS', studentId: actor._id }, { $set: changes }, { new: true, runValidators: true });
    if (!saved) throw new ApiError(409, 'Bài vừa được nộp');
    return presentAttempt(actor, saved, exam.showResults);
  };
  
  const gradeEssay = async (actor, attemptId, grades = [], expectedUpdatedAt) => {
    const attempt = await scopedDocument(ExamAttempt, actor, attemptId);
    if (!attempt) throw new ApiError(404, 'Không tìm thấy bài làm');
    const exam = await examDocument(actor, attempt.examId);
    await validateExamRefs(actor, exam, exam.schoolId);
    if (!['SUBMITTED', 'GRADED'].includes(attempt.status)) throw new ApiError(409, 'Bài chưa nộp');
    if (expectedUpdatedAt !== undefined && new Date(expectedUpdatedAt).getTime() !== attempt.updatedAt?.getTime()) throw new ApiError(409, 'Điểm vừa được cập nhật. Vui lòng tải lại bài làm.');
    const previousStatus = attempt.status;
    if (!Array.isArray(grades)) throw new ApiError(400, 'grades phải là danh sách');
    const questionById = new Map((exam.questions || []).map(q => [String(q._id), q]));
    const gradeByQuestionId = new Map();
    for (const g of grades) {
      const qid = String(g.questionId);
      const question = questionById.get(qid);
      if (!question || question.type !== 'ESSAY' || gradeByQuestionId.has(qid) || typeof g.pointsAwarded !== 'number' || !Number.isFinite(g.pointsAwarded) || g.pointsAwarded < 0 || g.pointsAwarded > question.points) throw new ApiError(400, 'Điểm/câu tự luận không hợp lệ');
      gradeByQuestionId.set(qid, g);
    }
  
    attempt.answers = attempt.answers.map((a) => {
      const g = gradeByQuestionId.get(String(a.questionId));
      if (!g) return a;
      return {
        ...(a.toObject ? a.toObject() : a),
        isCorrect: g.pointsAwarded > 0,
        pointsAwarded: Number(g.pointsAwarded) || 0,
      };
    });
    attempt.score = attempt.answers.reduce((sum, answer) => sum + (answer.pointsAwarded || 0), 0);
    const essayQuestionIds = new Set(exam.questions.filter(question => question.type === 'ESSAY').map(question => String(question._id)));
    attempt.pendingManualGrading = attempt.answers.filter(answer => essayQuestionIds.has(String(answer.questionId)) && String(answer.answerText || '').trim() && answer.isCorrect == null).length;
    const changes = {
      answers: attempt.answers,
      score: attempt.score,
      pendingManualGrading: attempt.pendingManualGrading,
      status: attempt.pendingManualGrading ? 'SUBMITTED' : 'GRADED',
    };
    if (attempt.gradeSyncStatus === 'SYNCED') {
      changes.gradeSyncStatus = 'NOT_REQUESTED';
      changes.gradeSyncError = '';
    }
    const updated = await persistence.savedFindOneAndUpdate(
      { _id: attempt._id, status: previousStatus, updatedAt: attempt.updatedAt },
      { $set: changes }, { new: true, runValidators: true }
    );
    if (!updated) throw new ApiError(409, 'Bài làm vừa thay đổi. Vui lòng tải lại trước khi chấm.');
    await syncReadyAttempt(updated, exam);
    return scopedDocument(ExamAttempt, actor, updated._id);
  };
  
  const listAttempts = async (actor, query = {}) => {
    const exams = await persistence.examsFind(applyQuery(await examScope(actor), query));
    const filter = { ...await schoolScope(actor), $and: [{ examId: { $in: exams.map(e => e._id) } }] };
    if (query.examId) filter.examId = query.examId;
    if (actor.role === ROLES.STUDENT) filter.studentId = actor._id;
    if (actor.role === ROLES.PARENT) filter.studentId = { $in: actor.parentOf || [] };
    const attempts = await persistence.attemptsFind(filter, { createdAt: -1 }, !personalActor(actor) && await cache.canAccess(actor.role, 'exams', 'update'));
    const now = new Date();
    const inProgressExamIds = [...new Set(
      attempts
        .filter(a => a.status === 'IN_PROGRESS' && a.examId)
        .map(a => String(a.examId._id || a.examId))
    )];
    const examById = inProgressExamIds.length
      ? new Map((await persistence.examsByIdsFind(inProgressExamIds)).map(e => [String(e._id), e]))
      : new Map();
    const refreshed = await Promise.all(attempts.map(async (attempt) => {
      if (attempt.status === 'IN_PROGRESS' && attempt.examId) {
        const exam = examById.get(String(attempt.examId._id || attempt.examId));
        const expired = exam && await expireAttempt(attempt, exam, now);
        if (expired && expired !== attempt) {
          await persistence.listAttemptsPopulate(expired, [{ path: 'studentId', select: 'name code' }, { path: 'examId', select: 'title showResults gradeTarget' }]);
        }
        return expired || attempt;
      }
      return attempt;
    }));
    return refreshed.map(a => presentAttempt(actor, a, a.examId?.showResults));
  };
  
  const listRoster = async (actor, id) => {
    if (personalActor(actor)) throw new ApiError(403, 'Không có quyền xem danh sách học sinh');
    const exam = await examDocument(actor, id);
    await validateExamRefs(actor, exam, exam.schoolId);
    if (!exam.classId) return [];
    const [students, attempts] = await Promise.all([
      persistence.rosterStudents({ schoolId: exam.schoolId, classId: exam.classId, role: ROLES.STUDENT, status: 'ACTIVE' }),
      persistence.rosterAttempts({ schoolId: exam.schoolId, examId: exam._id }),
    ]);
    const byStudent = new Map();
    for (const attempt of attempts) {
      if (!byStudent.has(String(attempt.studentId))) byStudent.set(String(attempt.studentId), []);
      const current = await expireAttempt(attempt, exam) || attempt;
      byStudent.get(String(attempt.studentId)).push(current.status === 'IN_PROGRESS' ? pick(current, ['_id', 'status', 'attemptNumber', 'startedAt', 'expiresAt']) : current);
    }
    return students.map(student => ({ student, attempts: byStudent.get(String(student._id)) || [] }));
  };

  return {
    listRoster,
    listExams,
    getExam,
    createExam,
    updateExam,
    correctAnswers,
    deleteExam,
    startAttempt,
    submitAttempt,
    saveDraft,
    gradeEssay,
    listAttempts,
  };
  
}

class ExamService {
  constructor(dependencies) {
    Object.assign(this, createExamService(dependencies));
  }
}

module.exports = ExamService;
