const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const BaseRepository = require('../../repository/common/shared/base.repository');
const SystemRepository = require('../../repository/common/platform/system.repository');
const { syncAllIndexes } = require('../../../scripts/sync-indexes');
const AuthThrottle = require('../../services/common/identity/auth-throttle.service');
const JobService = require('../../services/admin/job.service');
const authenticate = require('../../middleware/common/security/auth.middleware');
const tenant = require('../../middleware/common/security/tenant.middleware');
const bus = require('../../config/events/event-bus.config');
const f = require('./fixtures/business-fixture')();

test('startup enforces unique indexes when automatic indexing is disabled', async () => {
  const schema = new mongoose.Schema({
    code: { type: String, unique: true },
    label: { type: String, index: true },
  }, { autoIndex: false });
  const model = mongoose.model('StartupIndexFixture', schema);
  await model.init();
  assert.deepEqual((await model.collection.indexes()).map(index => index.name), ['_id_']);
  await new SystemRepository({ models: { fixture: model } }).initializeModels();
  assert.deepEqual((await model.collection.indexes()).map(index => index.name), ['_id_', 'code_1']);
  await model.create({ code: 'one' });
  await assert.rejects(model.create({ code: 'one' }), { code: 11000 });
});

test('index migration keeps a legacy index until its replacement can be created', async () => {
  const db = mongoose.connection.db;
  const users = f.models.user.collection;
  await users.createIndex({ googleId: 1 }, { name: 'googleId_1' });
  const failure = new Error('index creation failed');
  await assert.rejects(syncAllIndexes({
    db,
    models: { user: { createIndexes: async () => { throw failure; } } },
    log: () => {},
  }), failure);
  assert.ok((await users.indexes()).some(index => index.name === 'googleId_1'));
  const { dropped } = await syncAllIndexes({ db, models: { user: f.models.user }, log: () => {} });
  assert.ok(dropped.includes('users.googleId_1'));
  assert.ok((await users.indexes()).some(index => index.name === 'googleId_partial'));
});

test('tenant authorization observes a school moved to another cluster on the next request', async t => {
  const originalDomain = process.env.TENANT_BASE_DOMAIN;
  process.env.TENANT_BASE_DOMAIN = 'coverage.invalid';
  t.after(() => {
    if (originalDomain === undefined) delete process.env.TENANT_BASE_DOMAIN;
    else process.env.TENANT_BASE_DOMAIN = originalDomain;
  });
  const authorize = () => new Promise(resolve => tenant({
    hostname: 'cova.coverage.invalid',
    user: { role: 'CLUSTER_ADMIN', clusterId: f.school.clusterId },
  }, {}, resolve));
  assert.equal(await authorize(), undefined);
  await f.models.school.updateOne({ _id: f.school._id }, { clusterId: f.foreignSchool.clusterId });
  assert.equal((await authorize()).statusCode, 403);
});

test('import lookup contracts honor the supplied school and academic-year ordering', async () => {
  const r = f.repositories.import;
  await f.models.class.updateOne({ _id: f.foreignClass._id }, { name: '10A' });
  assert.equal(String((await r.findClassByNameFindOne({ name: '10A', schoolId: f.school._id }))._id), String(f.cls._id));
  assert.equal(String((await r.findStudentByCodeFindOne({ code: 'COV-ST', schoolId: f.school._id }))._id), String(f.student._id));
  assert.equal(await r.findStudentByCodeFindOne({ code: 'COV-ST', schoolId: f.foreignSchool._id }), null);
  assert.equal(String((await r.byNameFindOne({ name: '2026-2027', schoolId: f.school._id }))._id), String(f.year._id));
  assert.equal(String((await r.currentFindOne({ schoolId: f.school._id, isCurrent: true }))._id), String(f.year._id));
  assert.equal(String((await r.findYearByNameFindOne({ schoolId: f.school._id }, { startDate: -1 }))._id), String(f.year._id));
  assert.equal(String((await r.subjectFindOne({ schoolId: f.school._id, code: 'MATH' }))._id), String(f.subject._id));
  assert.equal(String((await r.subjectFindOne2({ schoolId: f.school._id, name: 'Math' }))._id), String(f.subject._id));
});

test('base repository population and count preserve selection and tenant filters', async () => {
  const r = new BaseRepository(f.models.user);
  const populated = await r.findOne({ _id: f.student._id }, 'schoolId classId');
  assert.equal(populated.schoolId.name, 'Coverage School');
  assert.equal(populated.classId.name, '10A');
  const bare = await r.findById(f.student._id, 42);
  assert.equal(String(bare.classId), String(f.cls._id));
  assert.equal(await r.count({ schoolId: f.school._id, role: 'STUDENT' }), 2);
  assert.equal(await r.count({ schoolId: f.foreignSchool._id, role: 'STUDENT' }), 1);
});

test('bulk notifications persist and emit only after successful writes; startup model initialization is awaitable', async t => {
  const events = [];
  const listener = data => events.push(String(data._id));
  bus.on('notification.created', listener);
  t.after(() => bus.off('notification.created', listener));
  const first = await f.repositories.system.createNotification({ userId: f.student._id, schoolId: f.school._id, title: 'One', message: 'First' });
  const rows = await f.repositories.system.insertNotifications([
    { userId: f.student._id, schoolId: f.school._id, title: 'Two', message: 'Second' },
    { userId: f.peer._id, schoolId: f.school._id, title: 'Three', message: 'Third' },
  ]);
  assert.deepEqual(events, [String(first._id), ...rows.map(row => String(row._id))]);
  assert.equal(await f.models.notification.countDocuments(), 3);
  await f.repositories.system.initializeModels(['notification', 'audit-log']);
  assert.ok((await f.models.notification.collection.indexes()).length > 0);
  await f.repositories.backup.assertUsable(mongoose.connection.db);
});

test('duplicate authentication counter upserts retry the existing row without losing concurrent attempts', async () => {
  const now = Date.now();
  const key = await f.services['auth-throttle'].consume('coverage', 'user@example.invalid', 10, now);
  const retry = new AuthThrottle({ persistence: {
    findOneAndUpdate: async () => { throw Object.assign(new Error('concurrent insert'), { code: 11000 }); },
    findOneAndUpdate2: (...args) => f.repositories['auth-throttle'].findOneAndUpdate2(...args),
  } });
  assert.equal(await retry.consume('coverage', 'user@example.invalid', 10, now), key);
  assert.equal((await f.models['auth-attempt'].findById(key)).count, 2);
  const outage = new AuthThrottle({ persistence: { findOneAndUpdate: async () => { throw Object.assign(new Error('outage'), { code: 'NETWORK' }); } } });
  await assert.rejects(() => outage.consume('coverage', 'user'), { code: 'NETWORK' });
});

test('a duplicate job enqueue recovers the same persisted job and list status is validated', async () => {
  const input = { schoolId: f.school._id, resourceId: new mongoose.Types.ObjectId(), kind: 'NOTIFICATION_EMAIL' };
  const original = await f.services.job.enqueue(input);
  const retry = new JobService({ persistence: {
    enqueueFindOneAndUpdate: async () => { throw Object.assign(new Error('concurrent insert'), { code: 11000 }); },
    enqueueFindOne: (...args) => f.repositories.job.enqueueFindOne(...args),
  }, services: { 'data-scope': f.services['data-scope'] } });
  assert.equal(String((await retry.enqueue(input))._id), String(original._id));
  assert.equal(await f.models.job.countDocuments(), 1);
  assert.equal((await f.services.job.list(f.admin, { status: 'QUEUED' })).total, 1);
  await assert.rejects(() => f.services.job.list(f.admin, { status: 'INVALID' }), error => error.statusCode === 400);
});

test('Google identity lookup and profile updates use persisted account fields without leaking them to getMe', async () => {
  await f.models.user.updateOne({ _id: f.student._id }, { googleId: 'provider-subject', password: 'fixture-only-hash' });
  const internal = await f.repositories.auth.loginWithGoogleFindOne({ googleId: 'provider-subject' });
  assert.equal(String(internal._id), String(f.student._id));
  assert.equal(internal.password, 'fixture-only-hash');
  const profile = await f.services.auth.updateProfile(f.student._id, { bio: 'Profile revised', role: 'SUPER_ADMIN' });
  assert.equal(profile.bio, 'Profile revised');
  assert.equal(profile.role, 'STUDENT');
  assert.equal(profile.password, undefined);
});

test('club cancellation and parent reads retain the registration and retake school boundary', async () => {
  const s = f.services.club;
  const club = await s.createClub(f.admin, { name: 'Coverage club', capacity: 5 });
  assert.equal((await s.listClubs(f.student)).length, 1);
  const registration = await s.register(f.student, club._id);
  assert.equal((await s.listRegistrations(f.parent)).length, 1);
  assert.equal((await s.listRegistrations(f.foreignStudent)).length, 0);
  await s.cancelRegistration(f.student, registration._id);
  assert.equal((await f.models['club-registration'].findById(registration._id)).status, 'CANCELLED');
  await s.createRetake(f.student, { subjectId: f.subject._id, reason: 'Improve result' });
  assert.equal((await s.listRetakes(f.parent)).length, 1);
  assert.equal((await s.listRetakes(f.foreignStudent)).length, 0);
});

test('failed downloads never count as completed downloads and dashboard cluster counts use actual schools', async () => {
  const asset = { _id: new mongoose.Types.ObjectId(), sizeBytes: 20 };
  const material = await f.models['learning-material'].create({ schoolId: f.school._id, uploadedBy: f.teacher._id, title: 'Download test', fileAssetId: asset._id, isShared: true });
  const download = await f.services['material-download'].start(f.student, asset);
  await f.services['material-download'].fail(download._id);
  assert.equal((await f.models['material-download'].findById(download._id)).status, 'FAILED');
  assert.equal((await f.services['material-download'].list(f.teacher, material._id)).totalDownloads, 0);
  const dashboard = await f.services['dashboard-factory'].create('CLUSTER_ADMIN').build(f.clusterAdmin);
  assert.deepEqual(dashboard.schools.map(school => String(school._id)), [String(f.school._id)]);
});

test('audit reads filter actions/resources and first-time merchant reads expose only public configuration', async () => {
  await f.repositories.system.createAudit({ actorId: f.admin._id, schoolId: f.school._id, action: 'CREATE', resource: 'Coverage', resourceId: 'one' });
  const rows = await f.services['admin-extra'].listAuditLogs(f.superAdmin, { schoolId: f.school._id, action: 'CREATE', resource: 'Coverage', limit: 1 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].resourceId, 'one');
  assert.equal((await f.services['school-payment-settings'].getVnpaySettings(f.admin)).configured, false);
});

test('admission school IDs are validated and a legacy unlinked account is repaired without a duplicate student', async () => {
  const s = f.services.admission;
  const payload = { schoolId: f.school._id, applicantName: 'Applicant', dateOfBirth: '2010-01-01', guardianName: 'Guardian', guardianPhone: '0901234567', requestedGrade: 10 };
  await assert.rejects(() => s.createPublic({ ...payload, schoolId: 'invalid' }), error => error.statusCode === 400);
  const row = await s.createPublic(payload);
  await s.review(f.admin, row._id, { status: 'ACCEPTED' });
  const existing = await f.user('legacyadmission', 'STUDENT', { classId: f.cls._id, admissionApplicationId: row._id });
  const enrolled = await s.enroll(f.admin, row._id);
  assert.equal(enrolled.alreadyEnrolled, true);
  assert.equal(enrolled.defaultPassword, null);
  assert.equal(String(enrolled.student._id), String(existing._id));
  assert.equal(String((await f.models['admission-application'].findById(row._id)).enrolledStudentId), String(existing._id));
  assert.equal(await f.models.user.countDocuments({ admissionApplicationId: row._id }), 1);
});

test('lesson-plan lists intersect the requested status/class/subject and reject invalid activities', async () => {
  const s = f.services['lesson-plan'];
  const data = { title: 'Coverage lesson', classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id, lessonDate: '2026-12-20', durationMinutes: 45 };
  await assert.rejects(() => s.create(f.teacher, { ...data, activities: [{ title: '', durationMinutes: 5 }] }), error => error.statusCode === 400);
  const row = await s.create(f.teacher, data);
  await assert.rejects(() => s.update(f.superAdmin, row._id, { title: 'Another author' }), error => error.statusCode === 403);
  assert.deepEqual((await s.list(f.teacher, { status: 'draft', classId: f.cls._id, subjectId: f.subject._id })).map(item => String(item._id)), [String(row._id)]);
  await assert.rejects(() => s.list(f.teacher, { status: 'INVALID' }), error => error.statusCode === 400);
  const meeting = await f.services['class-life'].createMeeting(f.teacher, { title: 'Parent review', classId: f.cls._id, academicYearId: f.year._id, scheduledAt: '2026-12-20' });
  await f.services['class-life'].rsvp(f.parent, meeting._id, { status: 'GOING' });
  assert.equal((await f.services['class-life'].listMeetings(f.parent))[0].response.status, 'GOING');
});

test('leave role restrictions and audience class filters cannot widen student permissions', async () => {
  await assert.rejects(() => f.services.leave.createLeave(f.student, {}), error => error.statusCode === 400);
  await assert.rejects(() => f.services.leave.createLeave(f.student, { type: 'TEACHER_ABSENCE', reason: 'Invalid role', fromDate: '2026-12-20', toDate: '2026-12-20' }), error => error.statusCode === 403);
  assert.deepEqual(await f.services['audience-scope'].classAudienceScope(f.admin), {});
});

test('cancelled subscription invoices remain cancelled when manual collection is attempted', async () => {
  const subscription = await f.services.subscription.upsertSubscription(f.superAdmin, { schoolId: f.school._id, plan: 'BASIC' });
  const invoice = await f.services.subscription.createInvoice(f.superAdmin, { subscriptionId: subscription._id });
  const cancelled = await f.repositories.subscription.invFindByIdAndUpdate(invoice._id, { status: 'CANCELLED' }, { new: true, runValidators: true });
  assert.equal(cancelled.status, 'CANCELLED');
  await assert.rejects(() => f.services.subscription.markInvoicePaid(f.superAdmin, invoice._id), error => error.statusCode === 409);
});

test('teacher submission lists populate student identity and retain the homework boundary', async () => {
  const homework = await f.models.homework.create({ schoolId: f.school._id, classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id, teacherId: f.teacher._id, title: 'List submissions', dueAt: '2099-01-01', status: 'PUBLISHED' });
  const submission = await f.models['homework-submission'].create({ schoolId: f.school._id, homeworkId: homework._id, studentId: f.student._id, answerText: 'Answer', status: 'SUBMITTED' });
  const rows = await f.services.homework.listSubmissions(f.teacher, homework._id);
  assert.deepEqual(rows.map(row => String(row._id)), [String(submission._id)]);
  assert.equal(String(rows[0].studentId._id), String(f.student._id));
  await f.models['homework-submission'].create({ schoolId: f.school._id, homeworkId: homework._id, studentId: f.peer._id, answerText: 'Peer answer', status: 'SUBMITTED' });
  const personal = await f.services.homework.listSubmissions(f.student, homework._id);
  assert.deepEqual(personal.map(row => String(row._id)), [String(submission._id)]);
  assert.equal(personal[0].studentId.code, 'COV-ST');
});

test('temporary passwords block protected routes until changed and an unassigned account gets no tenant scope', async t => {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'coverage-auth-functional-key';
  t.after(() => { if (previous === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous; });
  await f.models.user.updateOne({ _id: f.student._id }, { 'security.mustChangePassword': true });
  const req = { originalUrl: '/v1/api/classes', method: 'GET', headers: { authorization: 'Bearer ' + jwt.sign({ _id: f.student._id }, process.env.JWT_SECRET) } };
  const error = await new Promise(resolve => authenticate(req, {}, resolve));
  assert.equal(error.statusCode, 403);
  await f.models.user.updateOne({ _id: f.student._id }, { status: 'INACTIVE' });
  assert.equal((await new Promise(resolve => authenticate(req, {}, resolve))).statusCode, 401);
  const unassigned = { user: { role: 'STUDENT' }, hostname: 'localhost' };
  assert.equal((await new Promise(resolve => tenant(unassigned, {}, resolve))).statusCode, 403);
  assert.equal(unassigned.tenantFilter, undefined);
});
