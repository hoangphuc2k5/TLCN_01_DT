/** Database operations for exam; dependencies are wired in config/container.js. */
class ExamRepository {
  constructor({ models, shared, database }) {
    this.models = models;
    this.shared = shared;
    this.database = database;
  }

  rosterStudents(filter) { return this.models.user.find(filter).select('name code').sort({ name: 1 }).lean(); }
  rosterAttempts(filter) { return this.models['exam-attempt'].find(filter).select('+regradeHistory').sort({ attemptNumber: -1, startedAt: -1 }); }

  studentsFind(arg1) {
    return this.models["user"].find(arg1).select('classId');
  }

  examFindOne(filter, includeCorrections = false) {
    const query = this.models.exam.findOne(filter);
    return includeCorrections ? query.select('+answerCorrections') : query;
  }

  scoringTransaction(work) { return this.database.connection.transaction(work); }

  lockExamForScoring(id, session, includeCorrections = false) {
    const query = this.models.exam.findOneAndUpdate({ _id: id }, { $inc: { scoringVersion: 1 } }, { new: true, timestamps: false, session });
    return includeCorrections ? query.select('+answerCorrections') : query;
  }

  attemptForScoring(id, session) { return this.models['exam-attempt'].findById(id).session(session); }

  submittedAttempts(examId, session) {
    return this.models['exam-attempt'].find({ examId, status: { $in: ['SUBMITTED', 'GRADED'] } }).session(session);
  }

  writeRegradedAttempts(operations, session) {
    return this.models['exam-attempt'].bulkWrite(operations, { session });
  }

  saveCorrectedExam(exam, session) { return exam.save({ session }); }

  listExamsFind(arg1, arg2, arg3) {
    return this.models["exam"].find(arg1).populate('subjectId', 'name code').populate('classId', 'name').populate('createdBy', 'name').select(arg2).sort(arg3).limit(200);
  }

  getExamPopulate(document, arg2) {
    return document.populate(arg2);
  }

  createExamCreate(arg1) {
    return this.models["exam"].create(arg1);
  }

  updateExamExists(arg1) {
    return this.models["exam-attempt"].exists(arg1);
  }

  updateExamSave(document) {
    return document.save();
  }

  async deleteDraft(filter) {
    const result = await this.models.exam.deleteOne(filter);
    if (result.deletedCount) await this.models['course-item'].deleteMany({ resourceId: filter._id, type: 'EXAM' });
    return result;
  }

  activeFindOne(arg1, arg2) {
    return this.models["exam-attempt"].findOne(arg1).sort(arg2);
  }

  countCountDocuments(arg1) {
    return this.models["exam-attempt"].countDocuments(arg1);
  }

  startAttemptCreate(arg1) {
    return this.models["exam-attempt"].create(arg1);
  }

  savedFindOneAndUpdate(arg1, arg2, arg3) {
    return this.models["exam-attempt"].findOneAndUpdate(arg1, arg2, arg3);
  }

  savedFindOneAndUpdate2(arg1, arg2, arg3) {
    return this.models["exam-attempt"].findOneAndUpdate(arg1, arg2, arg3);
  }

  examsFind(arg1) {
    return this.models["exam"].find(arg1).select('_id');
  }

  attemptsFind(arg1, arg2, includeHistory = false) {
    const query = this.models["exam-attempt"].find(arg1).populate('studentId', 'name code').populate('examId', 'title showResults gradeTarget').sort(arg2).limit(100);
    return includeHistory ? query.select('+regradeHistory') : query;
  }

  examsByIdsFind(ids) {
    return this.models["exam"].find({ _id: { $in: ids } }).select('durationMinutes questions showResults gradeTarget createdBy classId subjectId schoolId');
  }
  gradeSyncOwner(id, schoolId) { return this.models.user.findOne({ _id: id, schoolId, status: 'ACTIVE' }).select('role schoolId clusterId status'); }
  markAttemptGradeSync(id, values) { return this.models['exam-attempt'].updateOne({ _id: id }, { $set: values }); }
  readyAttemptsForSync(examId) { return this.models['exam-attempt'].find({ examId, pendingManualGrading: 0, status: { $in: ['SUBMITTED', 'GRADED'] } }).sort({ attemptNumber: -1, submittedAt: -1 }); }

  listAttemptsPopulate(document, arg2) {
    return document.populate(arg2);
  }
}

module.exports = ExamRepository;
