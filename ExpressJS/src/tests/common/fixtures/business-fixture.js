const { before, beforeEach, after } = require('node:test');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
const container = require('../../../config/container');

module.exports = function businessFixture() {
  const fixture = { models: container.models, services: container.services, repositories: container.repositories };
  const m = fixture.models;
  let mongo;
  before(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(mongo.getUri());
    await Promise.all(Object.values(m).map(model => model.init()));
    await fixture.services.role.seedSystemRoles({ force: true });
  });
  beforeEach(async () => {
    await Promise.all(Object.entries(m).filter(([name]) => name !== 'role').map(([, model]) => model.deleteMany({})));
    const cluster = await m.cluster.create({ name: 'Coverage cluster', code: 'COV' });
    const otherCluster = await m.cluster.create({ name: 'Other cluster', code: 'OTHER' });
    const school = await m.school.create({ name: 'Coverage School', code: 'COVA', subdomain: 'cova', clusterId: cluster._id });
    const foreignSchool = await m.school.create({ name: 'Foreign School', code: 'COVB', subdomain: 'covb', clusterId: otherCluster._id });
    const year = await m['academic-year'].create({ schoolId: school._id, name: '2026-2027', startDate: '2026-08-01', endDate: '2027-07-01', isCurrent: true });
    const foreignYear = await m['academic-year'].create({ schoolId: foreignSchool._id, name: '2026-2027', startDate: '2026-08-01', endDate: '2027-07-01' });
    const user = (name, role, extra = {}) => m.user.create({ name, email: `${name}@coverage.invalid`, role, schoolId: school._id, clusterId: cluster._id, ...extra });
    const superAdmin = await user('super', 'SUPER_ADMIN', { schoolId: null, clusterId: null });
    const clusterAdmin = await user('clusteradmin', 'CLUSTER_ADMIN', { schoolId: null });
    const admin = await user('admin', 'SCHOOL_ADMIN');
    const academic = await user('academic', 'ACADEMIC_AFFAIRS');
    const teacher = await user('teacher', 'HOMEROOM_TEACHER');
    const otherTeacher = await user('otherteacher', 'SUBJECT_TEACHER');
    const cls = await m.class.create({ schoolId: school._id, academicYearId: year._id, name: '10A', gradeLevel: 10, homeroomTeacherId: teacher._id });
    const foreignClass = await m.class.create({ schoolId: foreignSchool._id, academicYearId: foreignYear._id, name: '10B', gradeLevel: 10 });
    const subject = await m.subject.create({ schoolId: school._id, name: 'Math', code: 'MATH' });
    const student = await user('student', 'STUDENT', { classId: cls._id, code: 'COV-ST' });
    const peer = await user('peer', 'STUDENT', { classId: cls._id });
    const foreignStudent = await user('foreignstudent', 'STUDENT', { schoolId: foreignSchool._id, clusterId: otherCluster._id, classId: foreignClass._id });
    const parent = await user('parent', 'PARENT', { parentOf: [student._id] });
    const assignment = await m['teacher-assignment'].create({ schoolId: school._id, teacherId: teacher._id, classId: cls._id, subjectId: subject._id, academicYearId: year._id });
    Object.assign(fixture, { cluster, otherCluster, school, foreignSchool, year, foreignYear, superAdmin, clusterAdmin, admin, academic, teacher, otherTeacher, cls, foreignClass, subject, student, peer, foreignStudent, parent, assignment, user });
  });
  after(async () => {
    await mongoose.disconnect();
    if (mongo) await mongo.stop();
  });
  return fixture;
};
