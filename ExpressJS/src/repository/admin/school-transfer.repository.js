class SchoolTransferRepository {
  constructor({ models }) { this.models = models; }
  school(id, session) { return this.models.school.findById(id).session(session || null); }
  schools(filter = { status: 'ACTIVE' }, session) {
    return this.models.school.find(filter).select('name code clusterId educationLevels schoolType status').sort({ name: 1 }).session(session || null).lean();
  }
  student(id, session) {
    return this.models.user.findOne({ _id: id, role: 'STUDENT' }).select('+pendingSchoolTransferId').session(session || null);
  }
  students(filter, paging, session) {
    const query = this.models.user.find({ ...filter, role: 'STUDENT' })
      .select('name code dateOfBirth gender classId schoolId status classHistory pendingSchoolTransferId')
      .session(session || null);
    if (paging) query.select('-classHistory').skip(paging.skip).limit(paging.limit).sort({ name: 1, _id: 1 });
    return query.lean();
  }
  classrooms(filter, session) {
    return this.models.class.find(filter).select('schoolId academicYearId name gradeLevel status maxStudents').session(session || null).lean();
  }
  classroom(id, session) { return this.models.class.findById(id).session(session || null); }
  year(id, session) { return this.models['academic-year'].findById(id).session(session || null); }
  years(ids, session) { return this.models['academic-year'].find({ _id: { $in: ids } }).session(session || null).lean(); }
  studentCounts(schoolIds, classIds, session) {
    return this.models.user.aggregate([
      { $match: { status: 'ACTIVE', role: 'STUDENT', schoolId: { $in: schoolIds } } },
      { $group: { _id: { schoolId: '$schoolId', classId: '$classId' }, count: { $sum: 1 } } },
    ]).session(session || null).then(rows => {
      const school = new Map();
      const classroom = new Map();
      const requestedClasses = new Set(classIds.map(String));
      for (const row of rows) {
        const schoolKey = String(row._id.schoolId);
        const classKey = String(row._id.classId);
        school.set(schoolKey, (school.get(schoolKey) || 0) + row.count);
        if (requestedClasses.has(classKey)) classroom.set(classKey, row.count);
      }
      return { school, classroom };
    });
  }
  activeSchoolAdmins(schoolIds, session) {
    return this.models.user.find({ schoolId: { $in: schoolIds }, role: 'SCHOOL_ADMIN', status: 'ACTIVE' })
      .select('schoolId').session(session).lean();
  }
  createNotifications(data, session) { return this.models.notification.insertMany(data, { session }); }
  lockStudents(ids, session) {
    return this.models.user.updateMany({ _id: { $in: ids }, role: 'STUDENT' }, { $inc: { academicRevision: 1 } }, { session });
  }
  createMany(data, session) { return this.models['school-transfer'].insertMany(data, { session }); }
  find(id, session) { return this.models['school-transfer'].findById(id).session(session || null); }
  populateDetail(request) {
    const keepReference = (document, id) => document || id;
    return request.populate([
      { path: 'fromClassId toClassId', select: 'name gradeLevel academicYearId', transform: keepReference },
      { path: 'toAcademicYearId', select: 'name', transform: keepReference },
      { path: 'createdBy approvedBy history.actorId', select: 'name', transform: keepReference },
    ]);
  }
  findRows(filter, session) {
    return this.models['school-transfer'].find(filter).select('-handover -history').session(session || null).lean();
  }
  list(filter, paging = { skip: 0, limit: 200 }) {
    return this.models['school-transfer'].find(filter).select('-handover -history')
      .populate('fromSchoolId toSchoolId', 'name code clusterId educationLevels schoolType')
      .populate('fromClassId toClassId', 'name gradeLevel academicYearId')
      .sort({ createdAt: -1, _id: -1 }).skip(paging.skip).limit(paging.limit).lean();
  }
  countRequests(filter) { return this.models['school-transfer'].countDocuments(filter); }
  gradesFor(scopes, session) {
    if (!scopes.length) return [];
    return this.models.grade.find({ $or: scopes })
      .select('studentId schoolId academicYearId classId subjectId semester scores average classification transferHistory')
      .populate([
        { path: 'subjectId', select: 'name code', ordered: true },
        { path: 'academicYearId', select: 'name' },
        { path: 'classId', select: 'name' },
      ]).session(session || null).lean();
  }
  countStudents(filter, session) { return this.models.user.countDocuments({ ...filter, role: 'STUDENT', status: 'ACTIVE' }).session(session); }
  subscriptions(schoolIds, session) {
    return this.models.subscription.find({ schoolId: { $in: schoolIds }, status: 'ACTIVE',
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    }).session(session || null).lean();
  }
  moveStudentOperation(student, target, school, request) {
    const placement = target ? {} : { pendingSchoolTransferId: request._id };
    return { updateOne: {
      filter: { _id: student._id, schoolId: student.schoolId, classId: student.classId, role: 'STUDENT', status: 'ACTIVE' },
      update: {
        $set: { schoolId: school._id, clusterId: school.clusterId, classId: target?._id || null, ...placement },
        $inc: { academicRevision: 1, 'security.sessionVersion': 1 },
        $unset: { 'security.challenge': 1, 'security.setup': 1, ...(target ? { pendingSchoolTransferId: 1 } : {}) },
      },
    } };
  }
  assignStudentOperation(student, target, request) {
    return { updateOne: {
      filter: {
        _id: student._id, schoolId: request.toSchoolId, classId: null,
        pendingSchoolTransferId: request._id, role: 'STUDENT', status: 'ACTIVE',
      },
      update: {
        $set: { classId: target._id },
        $unset: { pendingSchoolTransferId: 1 },
        $inc: { academicRevision: 1 },
      },
    } };
  }
  writeStudents(operations, session) {
    return this.models.user.bulkWrite(operations, { session });
  }
  writeRequests(operations, session) {
    return this.models['school-transfer'].bulkWrite(operations, { session });
  }
}
module.exports = SchoolTransferRepository;
