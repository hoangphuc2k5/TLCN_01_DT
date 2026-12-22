// Local E2E only: never connects to MONGODB_URI or imports the production seed.
const path = require('node:path');
const useConfiguredVnpay = (process.env.E2E_USE_VNPAY_SANDBOX || process.env.PHASE0_USE_VNPAY_SANDBOX) === 'true';

if (useConfiguredVnpay) {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
  const missingVnpayConfig = ['VNPAY_TMN_CODE', 'VNPAY_HASH_SECRET']
    .filter(name => !process.env[name]?.trim());
  if (missingVnpayConfig.length) {
    throw new Error(`Sandbox fixture requires ${missingVnpayConfig.join(', ')} in ExpressJS/.env`);
  }
  const configuredGateway = new URL(process.env.VNPAY_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html');
  if (configuredGateway.origin !== 'https://sandbox.vnpayment.vn'
    || configuredGateway.pathname !== '/paymentv2/vpcpay.html'
    || configuredGateway.username || configuredGateway.password || configuredGateway.search || configuredGateway.hash) {
    throw new Error('Sandbox fixture only permits the HTTPS VNPay sandbox gateway');
  }
}

const fixturePort = Number(process.env.E2E_PORT || process.env.PHASE0_PORT || 8091);
if (!Number.isInteger(fixturePort) || fixturePort < 1024 || fixturePort > 65535) {
  throw new Error('E2E_PORT must be an integer from 1024 to 65535');
}

Object.assign(process.env, {
  VNPAY_URL: useConfiguredVnpay
    ? (process.env.VNPAY_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html')
    : 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
  VNPAY_RETURN_URL: useConfiguredVnpay
    ? (process.env.E2E_VNPAY_RETURN_URL || process.env.PHASE0_VNPAY_RETURN_URL || 'http://127.0.0.1:5177/payments/vnpay-return')
    : 'http://127.0.0.1:5175/payments/vnpay-return',
  NODE_ENV: 'test', JWT_SECRET: 'e2e-local-fixture-secret', AUTH_MFA_ENCRYPTION_KEY: 'ab'.repeat(32),
  PAYMENT_CONFIG_ENCRYPTION_KEY: 'cd'.repeat(32),
  ALLOW_PASSWORD_LOGIN: 'true', AUTH_GMAIL_ONLY: 'false',
  GOOGLE_CLIENT_ID: '', GMAIL_USER: '', GMAIL_APP_PASSWORD: '',
  FILE_STORAGE_DRIVER: 'local', FILE_MAX_BYTES: '10485760', FILE_DEFAULT_QUOTA_BYTES: '5368709120',
});
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const fs = require('node:fs/promises');
const os = require('node:os');
const app = require('../src/app');
const http = require('node:http');
const { attachMessageGateway } = require('../src/config/realtime/realtime.config');
const Role = require("../src/models/admin/role.model");
const Cluster = require("../src/models/admin/cluster.model");
const School = require("../src/models/admin/school.model");
const User = require("../src/models/admin/user.model");
const Class = require("../src/models/admin/class.model");
const Year = require("../src/models/admin/academic-year.model");
const Subject = require("../src/models/admin/subject.model");
const Assignment = require("../src/models/admin/teacher-assignment.model");
const { ROLE_PERMISSIONS } = require('../src/config/constants/permissions.config');
const { legacyPermissionsToEntries, DEFAULT_ROLE_LEVELS } = require('../src/config/constants/permission-catalog.config');
const cache = require("../src/config/container").services["role-permission-cache"];
const authThrottle = require('../src/config/container').services['auth-throttle'];
const consumeAuthAttempt = authThrottle.consume;
// The isolated suite compresses hundreds of legitimate logins from one
// loopback IP into ten minutes. Preserve account/MFA limits and production
// routing; give only this fixture's shared IP bucket a suite-sized budget.
authThrottle.consume = (channel, identity, limit, now) => consumeAuthAttempt(
  channel, identity, channel === 'ip' ? 1000 : limit, now
);

let mongo, server, messageGateway, storageRoot;
async function start() {
  console.log('Preparing isolated MongoDB fixture');
  storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'edumoet-e2e-'));
  process.env.FILE_LOCAL_ROOT = storageRoot;
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { downloadDir: path.resolve(__dirname, '../node_modules/.cache/mongodb-memory-server') } });
  await mongoose.connect(mongo.getUri());
  console.log('Seeding isolated fixture accounts');
  await Role.create(Object.entries(ROLE_PERMISSIONS).map(([code, keys]) => ({ code, name: code, level: DEFAULT_ROLE_LEVELS[code], permissions: legacyPermissionsToEntries(keys) })));
  await Role.create({ code: 'QA_READER', name: 'QA chỉ xem', level: 35, permissions: ['classes', 'grades', 'attendance', 'fees', 'exams', 'materials', 'library', 'facilities', 'conduct', 'templates', 'support', 'subscriptions', 'jobs'].map(resource => ({ resource, actions: ['view'] })) });
  await Role.create({ code: 'QA_CREATOR', name: 'QA tạo học liệu', level: 35, permissions: [{ resource: 'materials', actions: ['view', 'create'] }] });
  const cluster = await Cluster.create({ name: 'QA Cluster', code: 'QA' });
  const password = await bcrypt.hash('Phase0@Test123', 4);
  await User.create({ name: 'QA Super Admin', email: 'superadmin@test.invalid', password, role: 'SUPER_ADMIN' });
  await User.create({ name: 'QA Cluster Admin', email: 'clusteradmin@test.invalid', password, role: 'CLUSTER_ADMIN', clusterId: cluster._id });
  for (let i = 0; i < 2; i++) {
    const school = await School.create({ name: `QA School ${i}`, code: `QA${i}`, subdomain: `qa${i}`, clusterId: cluster._id });
    await Role.create({ code: `QA_LOCAL_${i}`, name: `QA Local Role ${i}`, level: 35, schoolId: school._id, permissions: [{ resource: 'grades', actions: ['view'] }] });
    const year = await Year.create({ schoolId: school._id, name: '2026-2027', startDate: '2026-08-01', endDate: '2027-06-01' });
    const cls = await Class.create({ schoolId: school._id, academicYearId: year._id, name: `QA Class ${i}`, gradeLevel: 10 });
    const transferClass = i === 0
      ? await Class.create({ schoolId: school._id, academicYearId: year._id, name: 'QA Transfer Class 0', gradeLevel: 10 })
      : null;
    const subject = await Subject.create({ schoolId: school._id, name: 'QA Math', code: 'MATH' });
    const user = (name, role, extra = {}) => User.create({ name: `${name} ${i}`, email: `${name}${i}@test.invalid`, password, role, schoolId: school._id, clusterId: cluster._id, ...extra });
    const teacher = await user('teacher', 'SUBJECT_TEACHER');
    await user('academic', 'ACADEMIC_AFFAIRS');
    await user('homeroom', 'HOMEROOM_TEACHER');
    await user('accountant', 'ACCOUNTANT');
    await user('security', 'SUBJECT_TEACHER');
    const student = await user('student', 'STUDENT', { classId: cls._id, code: `QA-ST${i}` });
    const peer = await user('peer', 'STUDENT', { classId: cls._id, code: `QA-PEER${i}` });
    const transferStudent = transferClass
      ? await user('transfer', 'STUDENT', { classId: transferClass._id, code: 'QA-TR0' })
      : null;
    await user('parent', 'PARENT', { parentOf: [student._id] });
    await user('reader', 'QA_READER');
    await user('creator', 'QA_CREATOR');
    const librarian = await user('librarian', 'LIBRARIAN');
    const admin = await user('admin', 'SCHOOL_ADMIN');
    if (i === 0) {
      await require('../src/config/container').services['school-payment-settings'].saveVnpaySettings(
        { _id: admin._id, role: admin.role, schoolId: school._id },
        {
          merchantCode: useConfiguredVnpay ? process.env.VNPAY_TMN_CODE : 'TESTCODE',
          hashSecret: useConfiguredVnpay ? process.env.VNPAY_HASH_SECRET : 'isolated-vnpay-fixture-secret',
        }
      );
    }
    await require("../src/models/admin/job.model").create({ schoolId: school._id, kind: 'NOTIFICATION_EMAIL', resourceId: new mongoose.Types.ObjectId(), label: `QA Job ${i}`, status: 'FAILED', attempts: 2, maxAttempts: 2, totalAttempts: 2, lastError: 'SMTP_UNCONFIGURED' });
    await Assignment.create({ schoolId: school._id, teacherId: teacher._id, classId: cls._id, subjectId: subject._id, academicYearId: year._id });
    await require("../src/models/common/academics/homework.model").create({ schoolId: school._id, classId: cls._id, subjectId: subject._id, academicYearId: year._id, teacherId: teacher._id, title: `QA Homework ${i}`, instructions: 'Submit a short solution.', availableFrom: '2026-08-15T00:00:00.000Z', dueAt: '2027-01-15T23:59:00.000Z', maxScore: 10, status: 'PUBLISHED' });
    await require("../src/models/teacher/contact-book-entry.model").create({ schoolId: school._id, classId: cls._id, studentId: student._id, academicYearId: year._id, authorId: teacher._id, periodType: 'MONTH', periodKey: '2026-09', academicSummary: 'Fixture progress', conductSummary: 'Good', status: 'PUBLISHED', publishedAt: new Date() });
    await require("../src/models/teacher/class-activity.model").create({ schoolId: school._id, classId: cls._id, academicYearId: year._id, organizerId: teacher._id, title: `QA Class Activity ${i}`, scheduledAt: '2026-09-20T09:00:00.000Z', agenda: 'Class review', status: 'PUBLISHED', publishedAt: new Date() });
    await require("../src/models/teacher/parent-meeting.model").create({ schoolId: school._id, classId: cls._id, academicYearId: year._id, organizerId: teacher._id, title: `QA Parent Meeting ${i}`, scheduledAt: '2026-10-01T09:00:00.000Z', meetingUrl: 'https://meet.example.test/qa', agenda: 'Term review', status: 'SCHEDULED' });
    await require("../src/models/common/campus/club.model").create({ schoolId: school._id, name: `QA Science Club ${i}`, description: 'Fixture club', capacity: 20, coordinatorId: admin._id, status: 'OPEN' });
    await require("../src/models/admin/timetable.model").create({ schoolId: school._id, classId: cls._id, academicYearId: year._id, status: 'APPROVED', slots: [{ dayOfWeek: 1, period: 1, teacherId: teacher._id, subjectId: subject._id, room: `QA Room ${i}` }] });
    for (const pupil of [student, peer, ...(transferStudent ? [transferStudent] : [])]) {
      await require("../src/models/teacher/grade.model").create({ schoolId: school._id, classId: cls._id, subjectId: subject._id, academicYearId: year._id, studentId: pupil._id, teacherId: teacher._id, average: 8 });
      await require("../src/models/finance/fee-invoice.model").create({ schoolId: school._id, studentId: pupil._id, academicYearId: year._id, title: `QA Tuition ${pupil.name}`, amount: 100, dueDate: '2027-01-01' });
    }
    await require("../src/models/teacher/attendance.model").create({ schoolId: school._id, classId: cls._id, teacherId: teacher._id, date: '2026-09-01', records: [student, peer].map(pupil => ({ studentId: pupil._id, status: 'PRESENT' })) });
    await require("../src/models/common/academics/exam.model").create({ schoolId: school._id, classId: cls._id, subjectId: subject._id, createdBy: teacher._id, title: `QA Exam ${i}`, status: 'PUBLISHED', showResults: false, questions: [{ prompt: '1 + 1?', type: 'MCQ', options: [{ key: 'A', text: '2' }, { key: 'B', text: '3' }], correctKey: 'A', points: 1 }] });
    await require("../src/models/teacher/learning-material.model").create({ schoolId: school._id, classId: cls._id, uploadedBy: teacher._id, title: `QA Material ${i}`, fileUrl: '', isShared: true });
    await require("../src/models/teacher/learning-material.model").create({ schoolId: school._id, uploadedBy: admin._id, title: `QA Private Material ${i}`, isShared: false });
    const book = await require("../src/models/operations/library-book.model").create({ schoolId: school._id, title: `QA Book ${i}`, quantity: 2, available: 1 });
    await require("../src/models/operations/book-loan.model").create({ schoolId: school._id, bookId: book._id, borrowerId: student._id, dueAt: '2027-01-01' });
    for (const requester of [teacher, librarian]) await require("../src/models/common/campus/facility-request.model").create({ schoolId: school._id, requesterId: requester._id, itemName: `QA Room ${requester.name}`, from: '2026-10-01', to: '2026-10-02' });
    await require("../src/models/common/communication/announcement.model").create({ schoolId: school._id, createdBy: teacher._id, title: `QA Notice ${i}`, content: 'Fixture notice', scope: 'SCHOOL' });
    await require("../src/models/common/communication/announcement.model").create({ schoolId: school._id, classId: cls._id, createdBy: teacher._id, title: `QA Parent Notice ${i}`, content: 'Parent meeting', scope: 'CLASS', targetRoles: ['PARENT'] });
    await require("../src/models/common/scheduling/calendar-event.model").create({ schoolId: school._id, createdBy: teacher._id, title: `QA Event ${i}`, startAt: '2026-10-01', endAt: '2026-10-02' });
  }
  // Deliberately stale legacy link: dashboard and every personal list must reject it.
  const foreignChild = await User.findOne({ email: 'student1@test.invalid' }).select('_id');
  await User.updateOne({ email: 'parent0@test.invalid' }, { $push: { parentOf: foreignChild._id } });
  await cache.reload();
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  server = http.createServer(app); messageGateway = attachMessageGateway(server); server.listen(fixturePort, '127.0.0.1');
  server.on('error', async error => { console.error(error.message); await stop(); process.exitCode = 1; });
  server.on('listening', () => console.log(`Isolated E2E fixture ready on http://127.0.0.1:${fixturePort}${useConfiguredVnpay ? ' (VNPay sandbox credentials enabled)' : ''}`));
}
async function stop() {
  messageGateway?.close();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
  if (storageRoot && path.dirname(storageRoot) === path.resolve(os.tmpdir()) && path.basename(storageRoot).startsWith('edumoet-e2e-')) {
    await fs.rm(storageRoot, { recursive: true, force: true });
  }
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop().then(() => process.exit(0)));
start().catch(async error => { console.error(error.message); await stop(); process.exitCode = 1; });
