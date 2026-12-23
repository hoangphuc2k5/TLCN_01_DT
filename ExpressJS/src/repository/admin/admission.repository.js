/** Database operations for admission; dependencies are wired in config/container.js. */
class AdmissionRepository {
  constructor({ models, shared, database }) {
    this.models = models;
    this.shared = shared;
    this.database = database;
  }

  schoolFindById(arg1, session = null) {
    return this.models["school"].findById(arg1).select('_id schoolType educationLevels').session(session);
  }

  schoolFindOne(arg1) {
    return this.models["school"].findOne(arg1).select('_id name schoolType educationLevels');
  }

  createPublicCreate(arg1) {
    return this.models["admission-application"].create(arg1);
  }

  rowFindOne(arg1) {
    return this.models["admission-application"].findOne(arg1).select('trackingCode applicantName requestedGrade status reviewNote createdAt schoolId').populate('schoolId', 'name code');
  }

  listFind(arg1, arg2) {
    return this.models["admission-application"].find(arg1).populate('schoolId', 'name code').populate('reviewedBy', 'name email').populate('enrolledStudentId', 'name email code').sort(arg2).limit(500);
  }

  rowFindOne2(arg1, session = null) {
    return this.models["admission-application"].findOne(arg1).session(session);
  }

  studentFindByAdmissionId(arg1, session = null) {
    return this.models.user.findOne({ admissionApplicationId: arg1 }).select('+admissionApplicationId').session(session);
  }

  reviewSave(document, options = {}) {
    return document.save(options);
  }

  enrollmentClass(id, schoolId, session) {
    return this.models.class.findOne({ _id: id, schoolId }).session(session);
  }

  enrollmentYearExists(id, schoolId, session) {
    return this.models['academic-year'].exists({ _id: id, schoolId, status: 'ACTIVE' }).session(session);
  }

  enrollmentStudentCount(classId, schoolId, session) {
    return this.models.user.countDocuments({ classId, schoolId, role: 'STUDENT', status: 'ACTIVE' }).session(session);
  }
}

module.exports = AdmissionRepository;
