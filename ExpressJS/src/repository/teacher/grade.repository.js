/** Database operations for grade; dependencies are wired in config/container.js. */
class GradeRepository {
  constructor({ models, shared, database }) {
    this.models = models;
    this.shared = shared;
    this.database = database;
  }

  resultUpdateOne(arg1, arg2, arg3) {
    return this.models["user"].updateOne(arg1, arg2, arg3);
  }

  listGradesFind(arg1, arg2) {
    return this.shared.gradeRepo.find(arg1, arg2);
  }

  existingFindOne(arg1, arg2) {
    return this.models["grade"].findOne(arg1).session(arg2);
  }

  updatedFindOneAndUpdate(arg1, arg2, arg3) {
    return this.models["grade"].findOneAndUpdate(arg1, arg2, arg3);
  }

  writeGradeFindOne(arg1, arg2) {
    return this.models["grade"].findOne(arg1).session(arg2);
  }

  studentFindById(arg1, arg2) {
    return this.models["user"].findById(arg1).session(arg2);
  }

  writeGradeCreate(arg1, arg2) {
    return this.models["grade"].create(arg1, arg2);
  }

  initialFindById(arg1) {
    return this.shared.gradeRepo.findById(arg1);
  }

  gradeFindById(arg1, arg2) {
    return this.models["grade"].findById(arg1).session(arg2);
  }

  updatedFindOneAndUpdate2(arg1, arg2, arg3) {
    return this.models["grade"].findOneAndUpdate(arg1, arg2, arg3);
  }

  withStudentLockTransaction(arg1) {
    return this.database.connection.transaction(arg1);
  }

  syncSubmission(id, session) {
    return this.models['homework-submission'].findById(id).session(session);
  }

  syncHomework(id, session) {
    return this.models.homework.findById(id).session(session);
  }

  syncedGrade(filter, session) {
    return this.models.grade.findOne(filter).session(session);
  }
  syncAttempt(id, session) { return this.models['exam-attempt'].findById(id).session(session); }
  syncExam(id, session) { return this.models.exam.findById(id).session(session); }
  latestReadyAttempt(examId, studentId, session) {
    return this.models['exam-attempt'].findOne({ examId, studentId, status: { $in: ['SUBMITTED', 'GRADED'] }, pendingManualGrading: 0 }).sort({ attemptNumber: -1, submittedAt: -1 }).session(session);
  }
  markGradeSync(kind, id, values, session) {
    return this.models[kind].updateOne({ _id: id }, { $set: values }, { session });
  }
}

module.exports = GradeRepository;
