const { test, before, after } = require('node:test'); const assert = require('node:assert/strict'); const mongoose = require('mongoose'); const jwt = require('jsonwebtoken'); const { MongoMemoryReplSet } = require('mongodb-memory-server');
process.env.NODE_ENV = 'test'; process.env.JWT_SECRET = 'admission-test-secret'; process.env.ALLOW_PASSWORD_LOGIN = 'true';
const app = require("../../app"); const cache = require("../../config/container").services["role-permission-cache"]; const { ROLE_PERMISSIONS } = require("../../config/constants/permissions.config"); const { legacyPermissionsToEntries, DEFAULT_ROLE_LEVELS } = require("../../config/constants/permission-catalog.config"); const Role = require("../../models/admin/role.model"); const School = require("../../models/admin/school.model"); const User = require("../../models/admin/user.model"); const Admission = require("../../models/admin/admission-application.model"); const Year = require("../../models/admin/academic-year.model"); const Class = require("../../models/admin/class.model");
let mongo; let server; let origin; let school; let admin; let classroom;
const req = async (method, path, actor, body) => { const headers = { 'Content-Type': 'application/json' }; if (actor) headers.Authorization = `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}`; const r = await fetch(`${origin}/v1/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, ...(await r.json()) }; };
before(async () => { mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } }); await mongoose.connect(mongo.getUri()); await Role.create(Object.entries(ROLE_PERMISSIONS).map(([code, keys]) => ({ code, name: code, level: DEFAULT_ROLE_LEVELS[code], permissions: legacyPermissionsToEntries(keys) }))); await cache.reload(); school = await School.create({ name: 'Admission School', code: 'ADS', subdomain: 'ads' }); const year = await Year.create({ schoolId: school._id, name: '2026', startDate: '2026-01-01', endDate: '2026-12-31' }); classroom = await Class.create({ schoolId: school._id, academicYearId: year._id, name: '7A', gradeLevel: 7 }); await User.init(); await Admission.init(); admin = await User.create({ name: 'admin', email: 'admin@admission.invalid', role: 'SCHOOL_ADMIN', schoolId: school._id }); server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); origin = `http://127.0.0.1:${server.address().port}`; });
after(async () => { await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); await mongo.stop(); });
test('public applicant submits and tracks an application; staff reviews and enrolls exactly once', async () => { const body = { schoolCode: 'ADS', applicantName: 'New Student', dateOfBirth: '2012-05-10', guardianName: 'Guardian', guardianPhone: '0900000000', requestedGrade: 7 }; const created = await req('POST', '/admissions/public', null, body); assert.equal(created.status, 201); assert.match(created.data.trackingCode, /^ADM-/); const tracked = await req('GET', `/admissions/public/${created.data.trackingCode}`); assert.equal(tracked.status, 200); assert.equal(tracked.data.applicantName, 'New Student'); const list = await req('GET', '/admissions', admin); assert.equal(list.status, 200); assert.equal(list.data.length, 1); assert.equal((await req('PATCH', `/admissions/${created.data._id}/review`, admin, { status: 'ACCEPTED', reviewNote: 'Welcome' })).status, 200); assert.equal((await req('GET', `/admissions/public/${created.data.trackingCode}`)).data.status, 'ACCEPTED'); const payload = { email: 'student@admission.invalid', code: 'HS-001', classId: classroom._id }; const enrolled = await req('POST', `/admissions/${created.data._id}/enroll`, admin, payload); assert.equal(enrolled.status, 200); assert.equal(enrolled.data.student.role, 'STUDENT'); assert.equal(typeof enrolled.data.defaultPassword, 'string'); const enrolledUser = await User.findById(enrolled.data.student._id).select('+security'); assert.equal(enrolledUser.security.mustChangePassword, true); const repeated = await req('POST', `/admissions/${created.data._id}/enroll`, admin, payload); assert.equal(repeated.status, 200); assert.equal(repeated.data.alreadyEnrolled, true); assert.equal(await User.countDocuments({ admissionApplicationId: created.data._id }), 1); assert.equal((await req('PATCH', `/admissions/${created.data._id}/review`, admin, { status: 'REJECTED' })).status, 409); });
test('public validation and tenant scope are enforced', async () => { assert.equal((await req('POST', '/admissions/public', null, { schoolCode: 'MISSING', applicantName: 'x' })).status, 404); const foreignSchool = await School.create({ name: 'Foreign', code: 'FRG', subdomain: 'frg' }); const foreign = await Admission.create({ schoolId: foreignSchool._id, trackingCode: 'ADM-2099-FOREIGN', applicantName: 'Foreign', dateOfBirth: '2012-01-01', guardianName: 'G', guardianPhone: '1', requestedGrade: 1 }); assert.equal((await req('PATCH', `/admissions/${foreign._id}/review`, admin, { status: 'ACCEPTED' })).status, 404); });

const accepted = label => Admission.create({ schoolId: school._id, trackingCode: `ADM-BOUNDARY-${label}`, applicantName: label, dateOfBirth: '2012-05-10', guardianName: 'Guardian', guardianPhone: '0900000000', requestedGrade: 7, status: 'ACCEPTED' });
const enrollment = (label, classId) => ({ email: `${label}@admission.invalid`, classId });

test('public admission lookup exposes the school name and education levels for an exact school code', async () => {
  const found = await req('GET', '/admissions/public/schools/ads');
  assert.equal(found.status, 200);
  assert.deepEqual(found.data, { name: school.name, educationLevels: ['PRIMARY', 'SECONDARY', 'HIGH'] });
  const missing = await req('GET', '/admissions/public/schools/UNKNOWN');
  assert.equal(missing.status, 404);
});

test('public applications must target an education level supported by the school', async () => {
  const primary = await School.create({
    name: 'Primary Admissions School', code: 'PRIMARY-ADS', subdomain: 'primary-ads',
    educationLevels: ['PRIMARY'],
  });
  const body = {
    schoolCode: primary.code, applicantName: 'Applicant', dateOfBirth: '2018-01-01',
    guardianName: 'Guardian', guardianPhone: '0900000000',
  };
  assert.equal((await req('POST', '/admissions/public', null, { ...body, requestedGrade: 6 })).status, 409);
  assert.equal((await req('POST', '/admissions/public', null, { ...body, requestedGrade: 5 })).status, 201);
});

test('public submissions still accept an explicit legacy school subdomain', async () => {
  const result = await req('POST', '/admissions/public', null, {
    subdomain: school.subdomain,
    applicantName: 'Legacy Applicant',
    dateOfBirth: '2012-05-10',
    guardianName: 'Guardian',
    guardianPhone: '0900000000',
    requestedGrade: 7,
  });
  assert.equal(result.status, 201);
  const saved = await Admission.findOne({ trackingCode: result.data.trackingCode });
  assert.equal(String(saved.schoolId), String(school._id));
});

test('the public form routes each school code to its own school even when a subdomain matches', async () => {
  const other = await School.create({ name: 'Other Admissions School', code: 'OTHER-ADS', subdomain: 'admissions-other' });
  await School.create({ name: 'Matching Subdomain', code: 'MATCH-ADS', subdomain: 'other-ads' });
  for (const target of [school, other]) {
    const result = await req('POST', '/admissions/public', null, {
      schoolCode: target.code.toLowerCase(),
      applicantName: 'School Code Applicant',
      dateOfBirth: '2012-05-10',
      guardianName: 'Guardian',
      guardianPhone: '0900000000',
      requestedGrade: 7,
    });
    assert.equal(result.status, 201);
    const saved = await Admission.findOne({ trackingCode: result.data.trackingCode });
    assert.equal(String(saved.schoolId), String(target._id));
  }
});

test('enrollment rejects missing, inactive, wrong-grade, foreign, inactive-year and full classes without creating accounts', async () => {
  const year = await Year.findOne({ schoolId: school._id });
  const inactiveYear = await Year.create({ schoolId: school._id, name: 'Inactive', startDate: '2025-01-01', endDate: '2025-12-31', status: 'INACTIVE' });
  const [inactive, wrongGrade, full, oldYear] = await Class.create([
    { schoolId: school._id, academicYearId: year._id, name: 'Inactive 7', gradeLevel: 7, status: 'INACTIVE' },
    { schoolId: school._id, academicYearId: year._id, name: 'Grade 12', gradeLevel: 12 },
    { schoolId: school._id, academicYearId: year._id, name: 'Full 7', gradeLevel: 7, maxStudents: 1 },
    { schoolId: school._id, academicYearId: inactiveYear._id, name: 'Old 7', gradeLevel: 7 },
  ]);
  await User.create({ name: 'Existing', email: 'existing-seat@admission.invalid', role: 'STUDENT', schoolId: school._id, classId: full._id });
  const foreignSchool = await School.findOne({ code: 'FRG' });
  const foreignYear = await Year.create({ schoolId: foreignSchool._id, name: '2026', startDate: '2026-01-01', endDate: '2026-12-31' });
  const foreign = await Class.create({ schoolId: foreignSchool._id, academicYearId: foreignYear._id, name: 'Foreign 7', gradeLevel: 7 });
  const cases = [
    ['missing', undefined, 400], ['inactive', inactive._id, 409], ['grade', wrongGrade._id, 409],
    ['full', full._id, 409], ['year', oldYear._id, 409], ['invalid-id', 'invalid', 400],
    ['foreign', foreign._id, 400],
  ];
  for (const [label, classId, status] of cases) {
    const row = await accepted(label);
    const result = await req('POST', `/admissions/${row._id}/enroll`, admin, enrollment(label, classId));
    assert.equal(result.status, status, `${label}: ${result.EM}`);
    assert.equal(await User.countDocuments({ admissionApplicationId: row._id }), 0);
    assert.equal((await Admission.findById(row._id)).enrolledStudentId, null);
  }
  assert.equal(await User.countDocuments({ classId: full._id, role: 'STUDENT', status: 'ACTIVE' }), 1);
});

test('two enrollments racing for the last seat cannot exceed capacity', async () => {
  const year = await Year.findOne({ schoolId: school._id, status: 'ACTIVE' });
  const target = await Class.create({ schoolId: school._id, academicYearId: year._id, name: 'Last seat', gradeLevel: 7, maxStudents: 1 });
  const applicants = await Promise.all(['race-a', 'race-b'].map(accepted));
  const responses = await Promise.all(applicants.map((row, i) => req('POST', `/admissions/${row._id}/enroll`, admin, enrollment(`race-${i}`, target._id))));
  assert.deepEqual(responses.map(row => row.status).sort(), [200, 409]);
  assert.equal(await User.countDocuments({ classId: target._id, role: 'STUDENT', status: 'ACTIVE' }), 1);
  assert.equal(await Admission.countDocuments({ _id: { $in: applicants.map(row => row._id) }, enrolledStudentId: { $ne: null } }), 1);
});

test('concurrent repeats return one student and one temporary password', async () => {
  const row = await accepted('repeat');
  const responses = await Promise.all([0, 1].map(() => req('POST', `/admissions/${row._id}/enroll`, admin, enrollment('repeat', classroom._id))));
  assert.ok(responses.every(result => result.status === 200));
  assert.equal(new Set(responses.map(result => result.data.student._id)).size, 1);
  assert.equal(responses.filter(result => result.data.defaultPassword).length, 1);
  assert.equal(await User.countDocuments({ admissionApplicationId: row._id }), 1);
});

test('enrollment and class transfer share the last-seat guard', async () => {
  const year = await Year.findOne({ schoolId: school._id, status: 'ACTIVE' });
  const target = await Class.create({ schoolId: school._id, academicYearId: year._id, name: 'Transfer race', gradeLevel: 7, maxStudents: 1 });
  const pupil = await User.create({ name: 'Transfer pupil', email: 'transfer-race@admission.invalid', role: 'STUDENT', schoolId: school._id, classId: classroom._id });
  const row = await accepted('transfer-race');
  const results = await Promise.all([
    req('POST', `/admissions/${row._id}/enroll`, admin, enrollment('new-transfer-race', target._id)),
    req('PUT', `/users/${pupil._id}`, admin, { classId: target._id, transferSemester: 1, transferReason: 'Seat race check' }),
  ]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  assert.equal(await User.countDocuments({ classId: target._id, role: 'STUDENT', status: 'ACTIVE' }), 1);
});

test('a failed admission link write rolls back the student account', async () => {
  const container = require('../../config/container');
  const AdmissionService = require('../../services/admin/admission.service');
  const persistence = new Proxy(container.repositories.admission, {
    get(target, key) {
      if (key === 'reviewSave') return async () => { throw new Error('simulated admission write failure'); };
      return target[key];
    },
  });
  const service = new AdmissionService({ ...container, persistence });
  const row = await accepted('rollback');
  await assert.rejects(service.enroll(admin, row._id, enrollment('rollback', classroom._id)), /simulated admission write failure/);
  assert.equal(await User.countDocuments({ admissionApplicationId: row._id }), 0);
  assert.equal((await Admission.findById(row._id)).enrolledStudentId, null);
});
