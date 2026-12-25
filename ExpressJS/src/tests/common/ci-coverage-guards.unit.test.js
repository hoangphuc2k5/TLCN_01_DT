const { test } = require('node:test');
const assert = require('node:assert/strict');
const CourseRepository = require('../../repository/common/academics/course.repository');
const AcademicService = require('../../services/admin/academic.service');
const SchoolTransferService = require('../../services/admin/school-transfer.service');
const TenantService = require('../../services/admin/tenant.service');
const UserService = require('../../services/admin/user.service');
const CourseService = require('../../services/common/academics/course.service');
const ExamService = require('../../services/common/academics/exam.service');
const HomeworkService = require('../../services/common/academics/homework.service');
const ImportContext = require('../../services/common/files/import/context');
const GradesHandler = require('../../services/common/files/import/grades.handlers');
const ResourceService = require('../../services/common/platform/resource.service');
const { pageOf, batchEntries, currentLevel } = require('../../utils/common/academics/school-transfer.util');

const id = value => value;
const passThroughTx = async (_scope, fn) => fn({});

test('CourseRepository retries duplicate-key races and rethrows other errors', async () => {
  const dup = Object.assign(new Error('dup'), { code: 11000 });
  const boom = new Error('boom');
  let mode = 'dup';
  const makeModel = () => ({
    findOneAndUpdate: (_filter, _update, options) => ({
      lean: async () => {
        if (options?.upsert) {
          if (mode === 'dup') throw dup;
          if (mode === 'boom') throw boom;
        }
        return { _id: 'retried-item' };
      },
      then: (resolve, reject) => {
        const promise = (async () => {
          if (options?.upsert) {
            if (mode === 'dup') throw dup;
            if (mode === 'boom') throw boom;
          }
          return { _id: 'retried-item' };
        })();
        return promise.then(resolve, reject);
      },
    }),
    findOne: () => ({ lean: async () => ({ _id: 'existing-course' }) }),
  });
  const repo = new CourseRepository({ models: { course: makeModel(), 'course-item': makeModel() } });
  assert.deepEqual(await repo.ensureCourse({ k: 1 }), { _id: 'existing-course' });
  assert.equal((await repo.place({ k: 1 }, 'sec', 'sch'))._id, 'retried-item');
  mode = 'boom';
  await assert.rejects(() => repo.ensureCourse({ k: 1 }), error => error === boom);
  await assert.rejects(() => repo.place({ k: 1 }, 'sec', 'sch'), error => error === boom);
});

test('AcademicService rejects cluster admin creating a class in another cluster', async () => {
  const service = new AcademicService({
    persistence: { schoolForClass: async () => ({ _id: 's1', clusterId: 'other-cluster', educationLevels: ['HIGH'] }) },
    services: {
      'data-scope': { schoolScope: async () => ({}), personalStudentIds: async () => null, objectId: id },
      'write-scope': { targetSchool: async () => 's1', reference: async () => {}, scopedDocument: async () => null, pick: obj => obj, teaching: async () => {} },
      'schedule-transaction': passThroughTx,
    },
  });
  await assert.rejects(
    () => service.createClass({ role: 'CLUSTER_ADMIN', clusterId: 'own-cluster' }, { name: '10A', academicYearId: 'y1', gradeLevel: 10 }),
    error => error.statusCode === 403,
  );
});

test('school-transfer.util guards invalid paging, empty batches and unmatched placement', () => {
  assert.throws(() => pageOf({ page: -1 }), error => error.statusCode === 400);
  assert.throws(() => pageOf({ page: 1, limit: 101 }), error => error.statusCode === 400);
  assert.throws(() => batchEntries([], id, 'id'), error => error.statusCode === 400);
  assert.throws(() => batchEntries(Array(101).fill('a'), id, 'id'), error => error.statusCode === 400);
  assert.deepEqual(currentLevel({ schoolId: 's1', classId: 'c1' }, { schoolId: 's2', gradeLevel: 10 }, null), {});
});

test('SchoolTransferService covers school lookup scoping, duplicate races and mid-flight changes', async () => {
  const fromSchool = { _id: 'from', name: 'From', clusterId: 'c1', status: 'ACTIVE', educationLevels: ['HIGH'] };
  const toSchool = { _id: 'to', name: 'To', clusterId: 'c1', status: 'ACTIVE', educationLevels: ['HIGH'] };
  const otherSchool = { _id: 'other', name: 'Other', clusterId: 'c1', status: 'ACTIVE', educationLevels: ['HIGH'] };
  let schoolLookup = null;
  let createCalls = 0;
  let moved = false;
  const repo = {
    school: async () => schoolLookup,
    schools: async () => [fromSchool, toSchool, otherSchool],
    students: async () => [{ _id: 'st1', name: 'Student 1', schoolId: moved ? 'other' : 'from', classId: 'cls1', status: 'ACTIVE' }],
    classrooms: async () => [{ _id: 'cls1', schoolId: moved ? 'other' : 'from', gradeLevel: 10, status: 'ACTIVE' }],
    findRows: async () => [],
    list: async () => [],
    countRequests: async () => 0,
    countStudents: async () => 0,
    lockStudents: async () => {},
    createMany: async () => {
      createCalls += 1;
      if (createCalls === 1) throw Object.assign(new Error('dup'), { code: 11000 });
      return [];
    },
    activeSchoolAdmins: async () => [],
    createNotifications: async () => [],
    gradesFor: async () => [],
  };
  let txCalls = 0;
  const service = new SchoolTransferService({
    persistence: repo,
    services: {
      'data-scope': { objectId: id, schoolScope: async () => ({}) },
      'schedule-transaction': async (_s, fn) => {
        txCalls += 1;
        if (txCalls === 2) moved = true;
        return fn({});
      },
    },
  });
  const superAdmin = { _id: 'u1', role: 'SUPER_ADMIN', name: 'Admin' };
  const foreignAdmin = { _id: 'u2', role: 'SCHOOL_ADMIN', schoolId: 'other' };

  assert.equal((await service.schools(superAdmin)).length, 3);
  await assert.rejects(() => service.list(superAdmin, { schoolId: 'missing' }), error => error.statusCode === 404);
  schoolLookup = fromSchool;
  await assert.rejects(() => service.list(foreignAdmin, { schoolId: 'from' }), error => error.statusCode === 403);
  await assert.rejects(() => service.list(superAdmin, { schoolId: 'from', status: 'INVALID' }), error => error.statusCode === 400);
  const filtered = await service.list(superAdmin, { schoolId: 'from', status: 'PENDING' });
  assert.deepEqual(filtered.rows, []);

  const payload = { studentIds: ['st1'], toSchoolId: 'to', toEducationLevel: 'HIGH', requestedDate: '2026-12-01', reason: 'Move' };
  const dupResult = await service.createBatch(superAdmin, payload);
  assert.equal(dupResult.results[0].statusCode, 409);

  repo.createMany = async () => [];
  const changed = await service.createBatch(superAdmin, payload);
  assert.equal(changed.results[0].statusCode, 409);
});

test('SchoolTransferDecisions covers remaining validation and concurrency conflict guards', async () => {
  const fromSchool = { _id: 'from', name: 'From', clusterId: 'c1', status: 'ACTIVE', educationLevels: ['HIGH'] };
  const toSchool = { _id: 'to', name: 'To', clusterId: 'c1', status: 'ACTIVE', educationLevels: ['HIGH'] };
  let requestRow = {
    _id: 'r1', studentId: 'st1', studentName: 'Student', fromSchoolId: 'from', toSchoolId: 'to',
    fromClassId: 'cls1', gradeLevel: 10, fromEducationLevel: 'HIGH', toEducationLevel: 'HIGH',
    status: 'PENDING', open: true, sentAt: new Date(),
  };
  let studentRow = { _id: 'st1', name: 'Student', schoolId: 'from', classId: 'cls1', status: 'ACTIVE' };
  let classroomRow = { _id: 'cls1', schoolId: 'from', academicYearId: 'y0', gradeLevel: 10, status: 'ACTIVE', maxStudents: 30 };
  let targetYear = { _id: 'y1', schoolId: 'to', status: 'ACTIVE', startDate: '2026-08-01', endDate: '2027-07-01' };
  let sourceYear = { _id: 'y0', schoolId: 'from', status: 'ACTIVE', startDate: '2025-08-01', endDate: '2026-07-01' };
  let schoolCount = 0;
  let studentMatched = 1;
  let requestMatched = 1;

  const repo = {
    findRows: async () => [requestRow],
    schools: async () => [fromSchool, toSchool],
    students: async () => [studentRow],
    classrooms: async () => [classroomRow, { _id: 'cls2', schoolId: 'to', academicYearId: 'y1', gradeLevel: 10, status: 'ACTIVE', maxStudents: 30 }],
    studentCounts: async () => ({ school: new Map([['to', schoolCount]]), classroom: new Map([['cls2', 0]]) }),
    subscriptions: async () => [{ schoolId: 'to', maxStudents: 1 }],
    years: async () => [targetYear, sourceYear],
    lockStudents: async () => {},
    gradesFor: async () => [],
    moveStudentOperation: () => ({ updateOne: {} }),
    assignStudentOperation: () => ({ updateOne: {} }),
    writeStudents: async () => ({ matchedCount: studentMatched }),
    writeRequests: async () => ({ matchedCount: requestMatched }),
    activeSchoolAdmins: async () => [],
    createNotifications: async () => [],
  };
  const service = new SchoolTransferService({
    persistence: repo,
    services: { 'data-scope': { objectId: id, schoolScope: async () => ({}) }, 'schedule-transaction': passThroughTx },
  });
  const principal = { _id: 'p1', role: 'SCHOOL_ADMIN', schoolId: 'to', name: 'Principal' };

  await assert.rejects(() => service.decide(principal, 'r1', { action: 'accept', toEducationLevel: 'INVALID' }), e => e.statusCode === 400);
  classroomRow = { ...classroomRow, gradeLevel: 11 };
  await assert.rejects(() => service.decide(principal, 'r1', { action: 'accept' }), e => e.statusCode === 409);

  classroomRow = { ...classroomRow, gradeLevel: 10 };
  requestRow = { ...requestRow, sentAt: null, status: 'APPROVED' };
  await assert.rejects(() => service.decide(principal, 'r1', { action: 'accept', toEducationLevel: 'SECONDARY' }), e => e.statusCode === 400);
  await assert.rejects(() => service.decide(principal, 'r1', { action: 'accept', classId: 'cls2', academicYearId: 'y1' }), e => e.statusCode === 400);

  targetYear = { ...targetYear, status: 'INACTIVE' };
  await assert.rejects(() => service.decide(principal, 'r1', { action: 'accept', academicYearId: 'y1' }), e => e.statusCode === 400);

  targetYear = { ...targetYear, status: 'ACTIVE', startDate: '2026-08-01', endDate: '2027-07-01' };
  requestRow = { ...requestRow, sentAt: new Date(), status: 'PENDING' };
  schoolCount = 1;
  await assert.rejects(() => service.decide(principal, 'r1', { action: 'accept', gradeLevel: 10, academicYearId: 'y1' }), e => e.statusCode === 409);

  schoolCount = 0;
  studentMatched = 0;
  await assert.rejects(() => service.decide(principal, 'r1', { action: 'accept', gradeLevel: 10, academicYearId: 'y1' }), e => e.statusCode === 409);

  studentMatched = 1;
  requestMatched = 0;
  await assert.rejects(() => service.decide(principal, 'r1', { action: 'accept', gradeLevel: 10, academicYearId: 'y1' }), e => e.statusCode === 409);
});

test('TenantService covers invalid schoolType, missing update target and preschool unset', async () => {
  let updated = null;
  const service = new TenantService({
    persistence: {
      createSchoolFindById: async () => ({ _id: 'c1' }),
      schoolFindById: async () => ({ _id: 's1', schoolType: 'HIGH', educationLevels: ['HIGH'] }),
      updatedUpdateById: async (_id, changes) => {
        if (changes.$unset) return { _id: 's1', schoolType: 'PRESCHOOL', toJSON() { return this; } };
        return updated;
      },
      schoolHasUnsupportedClasses: async () => false,
      schoolHasPendingPlacements: async () => false,
    },
    services: {
      'data-scope': { objectId: id, pick: obj => obj },
      'write-scope': { pick: obj => obj },
      'schedule-transaction': passThroughTx,
    },
  });
  const superAdmin = { role: 'SUPER_ADMIN' };
  await assert.rejects(() => service.createSchool(superAdmin, { name: 'S', code: 'S', subdomain: 's', schoolType: 'UNKNOWN' }), e => e.statusCode === 400);
  await assert.rejects(() => service.updateSchool(superAdmin, 's1', { name: 'New' }), e => e.statusCode === 404);
  updated = { _id: 's1', name: 'New', schoolType: 'HIGH', educationLevels: ['HIGH'], toJSON() { return this; } };
  assert.equal((await service.updateSchool(superAdmin, 's1', { name: 'New' })).name, 'New');
  assert.equal((await service.updateSchool(superAdmin, 's1', { schoolType: 'PRESCHOOL' })).schoolType, 'PRESCHOOL');
});

test('UserService rejects deletion when the management snapshot changed', async () => {
  const existing = { _id: 'u2', role: 'STUDENT', schoolId: 's1', clusterId: 'c1', classId: 'cls1', status: 'ACTIVE', academicRevision: 1 };
  const service = new UserService({
    persistence: {
      existingFindById2: async () => existing,
      deleteManagedUser: async () => null,
    },
    services: {
      'data-scope': { objectId: id, schoolScope: async () => ({}) },
      'write-scope': { targetSchool: async () => 's1', reference: async () => {}, pick: obj => obj },
      role: { canManageAccountRole: () => true, assertCanManageLevel: async () => {} },
      'role-permission-cache': { ensureLoaded: async () => new Map([['STUDENT', { code: 'STUDENT', level: 10 }]]), getRole: async () => ({ code: 'STUDENT', level: 10 }), getRoleLevel: async () => 80 },
      'password-policy': { hash: async v => v, validate: () => {}, getDefaultPassword: () => 'default' },
      'student-transfer': {},
      subscription: {},
      'auth-security': {},
      'schedule-transaction': passThroughTx,
    },
  });
  await assert.rejects(() => service.deleteUser({ _id: 'u1', role: 'SUPER_ADMIN' }, 'u2'), e => e.statusCode === 409);
});

test('CourseService covers updateSection and unplace', async () => {
  let updated = { _id: 'sec1', title: 'Updated' };
  let unplaced = null;
  const service = new CourseService({
    persistence: {
      updateSection: async () => updated,
      unplace: async filter => { unplaced = filter; },
    },
    services: {
      'data-scope': { objectId: id, schoolScope: async () => ({}), personalStudentIds: async () => null },
      'role-permission-cache': { canAccess: async () => true },
    },
  });
  const course = { _id: 'course1', schoolId: 's1', classId: 'c1', subjectId: 'sub1', academicYearId: 'y1' };
  service.requireManage = async () => course;
  service.activities = async () => [{ type: 'MATERIAL', resourceId: 'm1' }];
  service.sectionValues = data => data;
  assert.deepEqual(await service.updateSection({ role: 'SUBJECT_TEACHER' }, 'course1', 'sec1', { title: 'Updated' }), updated);
  updated = null;
  await assert.rejects(() => service.updateSection({ role: 'SUBJECT_TEACHER' }, 'course1', 'sec1', { title: 'Updated' }), e => e.statusCode === 404);
  assert.equal(await service.place({ role: 'SUBJECT_TEACHER' }, 'course1', { type: 'MATERIAL', resourceId: 'm1' }), true);
  assert.deepEqual(unplaced, { courseId: 'course1', type: 'MATERIAL', resourceId: 'm1' });
});

test('ExamService rejects invalid schedule windows', async () => {
  const service = new ExamService({
    persistence: {},
    services: {
      'data-scope': { objectId: id, schoolScope: async () => ({}), personalStudentIds: async () => null, teacherClassScope: async () => ({}) },
      'write-scope': { targetSchool: async () => 's1', academicReferences: async () => {}, reference: async () => {}, pick: obj => obj, scopedDocument: async () => null },
      'role-permission-cache': { canAccess: async () => true },
    },
  });
  await assert.rejects(
    () => service.createExam({ role: 'SCHOOL_ADMIN', schoolId: 's1' }, { classId: 'c1', subjectId: 'sub1', title: 'Bad', startAt: '2026-10-02', endAt: '2026-10-01' }),
    e => e.statusCode === 400,
  );
});

test('HomeworkService listRoster masks UPLOADING submissions and keeps null/submitted states', async () => {
  const hw = { _id: 'hw1', schoolId: 's1', classId: 'c1', subjectId: 'sub1', academicYearId: 'y1', teacherId: 't1', status: 'PUBLISHED' };
  const service = new HomeworkService({
    persistence: {
      rowFindOne: async () => hw,
      assignmentsFind: async () => [{ classId: 'c1', subjectId: 'sub1', academicYearId: 'y1' }],
      validateReferencesExists: async () => true,
      rosterStudents: async () => [{ _id: 'st1' }, { _id: 'st2' }, { _id: 'st3' }],
      rosterSubmissions: async () => [
        { _id: 'sub1', studentId: 'st1', status: 'UPLOADING', secret: 'hidden' },
        { _id: 'sub2', studentId: 'st2', status: 'SUBMITTED' },
      ],
    },
    services: {
      'data-scope': { objectId: id, schoolScope: async () => ({ schoolId: 's1' }), personalStudentIds: async () => null },
      'write-scope': { targetSchool: async () => 's1', reference: async () => {} },
    },
  });
  const roster = await service.listRoster({ _id: 't1', role: 'SUBJECT_TEACHER', schoolId: 's1' }, 'hw1');
  assert.deepEqual(roster.map(r => r.submission), [{ status: 'UPLOADING' }, { _id: 'sub2', studentId: 'st2', status: 'SUBMITTED' }, null]);
});

test('ImportGradeHandlers rejects rows whose subject differs from the open course', async () => {
  const context = new ImportContext({
    persistence: {
      findStudentByCodeFindOne: async () => ({ _id: 'st1' }),
      subjectFindOne: async () => ({ _id: 'other-subject' }),
      subjectFindOne2: async () => null,
    },
    services: { grade: { upsertGrade: async () => assert.fail('must reject') } },
  });
  context.parseWorkbook = () => [{ studentCode: 'ST1', className: '10A', subjectCode: 'PHY', academicYear: '2026', score: 9 }];
  const result = await new GradesHandler({ context }).importGrades(
    { _id: 'actor', schoolId: 's1' },
    null,
    { classId: 'c1', className: '10A', subjectId: 'math', academicYearId: 'y1', academicYearName: '2026' },
  );
  assert.equal(result.failed, 1);
  assert.match(result.errors[0].message, /môn học đang mở/);
});

test('ResourceService checks teachingSubject when updating a subject-only material', async () => {
  let checked = null;
  const item = { _id: 'm1', uploadedBy: 't1', schoolId: 's1', subjectId: 'sub1', title: 'Old', save: async () => item };
  const service = new ResourceService({
    persistence: { updateMaterialSave: async doc => doc },
    services: {
      'data-scope': {},
      'write-scope': {
        scopedDocument: async () => item,
        pick: obj => obj,
        teachingSubject: async (...args) => { checked = args; },
      },
    },
  });
  const actor = { _id: 't1', role: 'SUBJECT_TEACHER', schoolId: 's1' };
  const updated = await service.updateMaterial(actor, 'm1', { title: 'New' });
  assert.equal(updated.title, 'New');
  assert.deepEqual(checked, [actor, 's1', 'sub1']);
});
