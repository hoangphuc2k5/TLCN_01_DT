/** Database operations for academic; dependencies are wired in config/container.js. */
class AcademicRepository {
  constructor({ models, shared, database }) {
    this.models = models;
    this.shared = shared;
    this.database = database;
  }

  listAcademicYearsFind(arg1) {
    return this.shared.academicYearRepo.find(arg1);
  }

  createAcademicYearNewDocument(arg1) {
    return new this.models["academic-year"](arg1).validate();
  }

  createAcademicYearUpdateMany(arg1, arg2) {
    return this.models["academic-year"].updateMany(arg1, arg2);
  }

  createAcademicYearCreate(arg1) {
    return this.shared.academicYearRepo.create(arg1);
  }

  studentsFind(arg1, options = {}) {
    const query = this.models["user"].find(arg1).select('classId');
    return options.limit ? query.limit(options.limit) : query;
  }

  assignmentsFind(arg1, arg2) {
    return this.shared.assignmentRepo.find(arg1, arg2);
  }

  assignmentFindOne(arg1) {
    return this.shared.assignmentRepo.findOne(arg1);
  }

  attendanceFindOne(arg1) {
    return this.shared.attendanceRepo.findOne(arg1);
  }

  gradeFindOne(arg1) {
    return this.shared.gradeRepo.findOne(arg1);
  }

  courseFindOne(arg1) {
    return this.models.course.findOne(arg1);
  }

  timetableFindOne(arg1) {
    return this.shared.timetableRepo.findOne(arg1);
  }

  subjectDeleteById(arg1) {
    return this.shared.subjectRepo.deleteById(arg1);
  }

  listClassesFind(arg1, arg2) {
    return this.shared.classRepo.find(arg1, arg2);
  }

  schoolForClass(schoolId, session) {
    return this.models.school.findById(schoolId).select('educationLevels schoolType clusterId').session(session);
  }

  createClassCreate(data, session) {
    return this.models.class.create([data], { session }).then(rows => rows[0]);
  }

  classForUpdate(id, schoolId, session) {
    return this.models.class.findOne({ _id: id, schoolId }).session(session);
  }

  updatedUpdateById(id, data, session = null) {
    return this.models.class.findByIdAndUpdate(id, data, { returnDocument: 'after', runValidators: true, session });
  }

  deleteClassDeleteById(arg1) {
    return this.shared.classRepo.deleteById(arg1);
  }

  listSubjectsFind(arg1) {
    return this.shared.subjectRepo.find(arg1);
  }

  createSubjectCreate(arg1) {
    return this.shared.subjectRepo.create(arg1);
  }

  subjectUpdateById(arg1, arg2) {
    return this.shared.subjectRepo.updateById(arg1, arg2);
  }

  listAssignmentsFind(arg1, arg2) {
    return this.shared.assignmentRepo.find(arg1, arg2);
  }

  createAssignmentCreate(arg1) {
    return this.shared.assignmentRepo.create(arg1);
  }

  assignmentUpdateById(arg1, arg2) {
    return this.shared.assignmentRepo.updateById(arg1, arg2);
  }

  deleteAssignmentDeleteById(arg1) {
    return this.shared.assignmentRepo.deleteById(arg1);
  }

  listStudentsInClassFind(arg1, arg2) {
    return this.shared.userRepo.find(arg1, arg2);
  }
}

module.exports = AcademicRepository;
