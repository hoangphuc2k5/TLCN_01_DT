const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { models, services, eventBus } = require('../../config/container');
const service = services['school-transfer'];
let mongo, from, to, other, source, target, fromAdmin, toAdmin, secondAdmin, stranger, student, grade;
const fails = status => error => error.statusCode === status;
const payload = () => ({ studentId: student._id, toSchoolId: to._id, reason: 'Gia đình chuyển nơi ở', requestedDate: '2026-11-01' });
const freshStudent = async () => models.user.create({ name: 'Student', email: `${new mongoose.Types.ObjectId()}@test.invalid`, role: 'STUDENT', schoolId: from._id, clusterId: from.clusterId, classId: source._id });
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  [from, to, other] = await models.school.create(['FROM', 'TO', 'OTHER'].map(code => ({ name: code, code, subdomain: code.toLowerCase(), clusterId: new mongoose.Types.ObjectId() })));
  const years = await models['academic-year'].create([from, to].map(s => ({ schoolId: s._id, name: '2026-2027', startDate: '2026-08-01', endDate: '2027-06-30' })));
  [source, target] = await models.class.create([from, to].map((s, i) => ({ schoolId: s._id, academicYearId: years[i]._id, name: '10A', gradeLevel: 10 })));
  [fromAdmin, toAdmin, stranger] = await models.user.create([from, to, other].map(s => ({ name: s.name, email: `${s.code}@test.invalid`, role: 'SCHOOL_ADMIN', schoolId: s._id, clusterId: s.clusterId })));
  secondAdmin = await models.user.create({ name: 'Second receiver', email: 'second-admin@test.invalid', role: 'SCHOOL_ADMIN', schoolId: to._id });
  await models.user.create([
    { name: 'Inactive', email: 'inactive-admin@test.invalid', role: 'SCHOOL_ADMIN', schoolId: to._id, status: 'INACTIVE' },
    { name: 'Teacher', email: 'teacher-notice@test.invalid', role: 'SUBJECT_TEACHER', schoolId: to._id },
  ]);
  student = await freshStudent();
  const subject = await models.subject.create({ schoolId: from._id, name: 'Math', code: 'MATH' });
  grade = await models.grade.create({ schoolId: from._id, studentId: student._id, academicYearId: years[0]._id, classId: source._id, subjectId: subject._id, teacherId: fromAdmin._id, semester: 1, scores: [{ type: 'MIDTERM', score: 8 }], average: 8 });
  await Promise.all(Object.values(models).map(model => model.init()));
});
after(async () => { await mongoose.disconnect(); if (mongo) await mongo.stop(); });
test('validates request and limits creation to source administrators', async () => {
  await assert.rejects(service.create(toAdmin, payload()), fails(403));
  await assert.rejects(service.create(student, payload()), fails(403));
  await assert.rejects(service.create(fromAdmin, { ...payload(), reason: ' ' }), fails(400));
  await assert.rejects(service.create(fromAdmin, { ...payload(), toSchoolId: from._id }), fails(400));
  await assert.rejects(service.create(fromAdmin, { ...payload(), requestedDate: 'bad' }), fails(400));
  await assert.rejects(service.create(fromAdmin, { ...payload(), requestedDate: '2026-02-31' }), fails(400));
});
test('deduplicates concurrent requests and scopes visibility to the two schools', async () => {
  const results = await Promise.allSettled([service.create(fromAdmin, payload()), service.create(fromAdmin, payload())]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.statusCode, 409);
  const request = results.find(r => r.status === 'fulfilled').value;
  assert.equal((await service.list(stranger)).length, 0);
  assert.equal((await service.list(toAdmin)).length, 1);
  await assert.rejects(service.detail(stranger, request._id), fails(403));
  await assert.rejects(service.decide(toAdmin, request._id, { action: 'approve' }), fails(403));
  await assert.rejects(service.decide(toAdmin, request._id, { action: 'accept', classId: target._id }), fails(409));
  assert.equal((await service.list({ role: 'CLUSTER_ADMIN', clusterId: from.clusterId })).length, 1);
  assert.equal(await models.notification.countDocuments({ type: 'SCHOOL_TRANSFER' }), 0);
});
test('source approval releases academic snapshot without moving student', async () => {
  const request = await models['school-transfer'].findOne({ studentId: student._id, open: true });
  await service.decide(fromAdmin, request._id, { action: 'approve' });
  const detail = await service.detail(toAdmin, request._id);
  assert.equal(detail.status, 'APPROVED');
  assert.equal(detail.handover.grades[0].average, 8);
  assert.equal(detail.handover.password, undefined);
  assert.equal(String((await models.user.findById(student._id)).schoolId), String(from._id));
  await assert.rejects(service.decide(fromAdmin, request._id, { action: 'approve' }), fails(409));
  await assert.rejects(service.decide(fromAdmin, request._id, { action: 'accept', classId: target._id }), fails(403));
  const notices = await models.notification.find({ 'meta.transferId': request._id, 'meta.status': 'APPROVED' }).select('+emailState');
  assert.deepEqual(notices.map(n => String(n.userId)).sort(), [toAdmin, secondAdmin].map(u => String(u._id)).sort());
  for (const notice of notices) {
    assert.equal(String(notice.schoolId), String(to._id));
    assert.equal(notice.emailState, 'NOT_REQUESTED');
    assert.equal(notice.isRead, false);
    assert.match(notice.message, /FROM.*Student/);
    assert.equal(notice.meta.status, 'APPROVED');
  }
});
test('invalid classes and full destinations roll back acceptance', async () => {
  const request = await models['school-transfer'].findOne({ studentId: student._id, open: true });
  await assert.rejects(service.decide(toAdmin, request._id, { action: 'accept', classId: source._id }), fails(400));
  await models.class.updateOne({ _id: target._id }, { maxStudents: 0 });
  await assert.rejects(service.decide(toAdmin, request._id, { action: 'accept', classId: target._id }), fails(409));
  assert.equal((await models['school-transfer'].findById(request._id)).status, 'APPROVED');
  assert.equal(String((await models.user.findById(student._id)).schoolId), String(from._id));
  assert.equal(await models.notification.countDocuments({ 'meta.transferId': request._id, 'meta.status': 'ACCEPTED' }), 0);
  await models.class.updateOne({ _id: target._id }, { maxStudents: 45, gradeLevel: 11 });
  await assert.rejects(service.decide(toAdmin, request._id, { action: 'accept', classId: target._id }), fails(400));
  await models.class.updateOne({ _id: target._id }, { gradeLevel: 10 });
});
test('accepts once, refreshes snapshot, preserves old records and parent links, revokes sessions', async () => {
  const request = await models['school-transfer'].findOne({ studentId: student._id, open: true });
  const parent = await models.user.create({ name: 'Parent', email: 'parent@test.invalid', role: 'PARENT', schoolId: from._id, parentOf: [student._id] });
  await models.grade.updateOne({ _id: grade._id }, { average: 9 });
  const results = await Promise.allSettled([1, 2].map(() => service.decide(toAdmin, request._id, { action: 'accept', classId: target._id })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.statusCode, 409);
  const moved = await models.user.findById(student._id).select('+security');
  assert.equal(String(moved.schoolId), String(to._id));
  assert.equal(String(moved.clusterId), String(to.clusterId));
  assert.equal(String(moved.classId), String(target._id));
  assert.equal(moved.security.sessionVersion, 1);
  assert.equal(String((await models.grade.findById(grade._id)).schoolId), String(from._id));
  assert.equal((await service.detail(toAdmin, request._id)).handover.grades[0].average, 9);
  assert.equal(String((await models.user.findById(parent._id)).parentOf[0]), String(student._id));
  const notices = await models.notification.find({ 'meta.transferId': request._id, 'meta.status': 'ACCEPTED' });
  assert.equal(notices.length, 1);
  assert.equal(String(notices[0].userId), String(fromAdmin._id));
  assert.equal(String(notices[0].schoolId), String(from._id));
  assert.match(notices[0].message, /TO.*Student.*10A/);
  const personal = await services.dashboard.listNotifications(fromAdmin);
  assert.ok(personal.some(n => String(n._id) === String(notices[0]._id)));
  assert.ok(!(await services.dashboard.listNotifications(stranger)).some(n => n.type === 'SCHOOL_TRANSFER'));
  await services.dashboard.markRead(fromAdmin, notices[0]._id);
  assert.equal((await models.notification.findById(notices[0]._id)).isRead, true);
  await assert.rejects(services.dashboard.markRead(toAdmin, notices[0]._id), fails(403));
});
test('source cancels stale requests; destination rejects only after approval', async () => {
  student = await freshStudent();
  let request = await service.create(fromAdmin, payload());
  await assert.rejects(service.decide(toAdmin, request._id, { action: 'reject', note: 'No' }), fails(403));
  await models.user.updateOne({ _id: student._id }, { classId: null });
  await assert.rejects(service.decide(fromAdmin, request._id, { action: 'approve' }), fails(409));
  await service.decide(fromAdmin, request._id, { action: 'cancel', note: 'Lớp thay đổi' });
  await models.user.updateOne({ _id: student._id }, { classId: source._id });
  request = await service.create(fromAdmin, payload());
  await service.decide(fromAdmin, request._id, { action: 'approve' });
  await assert.rejects(service.decide(toAdmin, request._id, { action: 'reject', note: '' }), fails(400));
  await service.decide(toAdmin, request._id, { action: 'reject', note: 'Không tiếp nhận' });
  assert.equal((await service.detail(fromAdmin, request._id)).status, 'REJECTED');
  assert.equal(String((await models.user.findById(student._id)).schoolId), String(from._id));
  const rejected = await models.notification.find({ 'meta.transferId': request._id, 'meta.status': 'REJECTED' });
  assert.equal(rejected.length, 1);
  assert.equal(String(rejected[0].userId), String(fromAdmin._id));
  assert.match(rejected[0].message, /Không tiếp nhận/);
  await assert.rejects(service.decide(toAdmin, request._id, { action: 'reject', note: 'Again' }), fails(403));
  assert.equal(await models.notification.countDocuments({ 'meta.transferId': request._id, 'meta.status': 'REJECTED' }), 1);
});
test('serializes competing transfers against the last class place', async () => {
  const requests = [];
  for (let i = 0; i < 2; i++) {
    student = await freshStudent();
    const request = await service.create(fromAdmin, payload());
    await service.decide(fromAdmin, request._id, { action: 'approve' });
    requests.push(request);
  }
  await models.class.updateOne({ _id: target._id }, { maxStudents: 2 });
  const results = await Promise.allSettled(requests.map(r => service.decide(toAdmin, r._id, { action: 'accept', classId: target._id })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.statusCode, 409);
  assert.equal(await models.user.countDocuments({ classId: target._id, role: 'STUDENT' }), 2);
});

test('notification failure rolls back reception and sends no live event; retry emits only committed notices', async () => {
  await models.class.updateOne({ _id: target._id }, { maxStudents: 45 });
  const pupil = await freshStudent();
  const request = await service.create(fromAdmin, { ...payload(), studentId: pupil._id });
  await service.decide(fromAdmin, request._id, { action: 'approve' });
  const emitted = [];
  const listener = notice => { if (String(notice.meta?.transferId) === String(request._id)) emitted.push(notice); };
  eventBus.on('notification.created', listener);
  const original = models.notification.insertMany;
  try {
    models.notification.insertMany = async function (...args) {
      await original.apply(this, args);
      throw new Error('Simulated notification persistence failure');
    };
    await assert.rejects(service.decide(toAdmin, request._id, { action: 'accept', classId: target._id }), /Simulated notification/);
    models.notification.insertMany = original;
    assert.equal((await models['school-transfer'].findById(request._id)).status, 'APPROVED');
    assert.equal(String((await models.user.findById(pupil._id)).schoolId), String(from._id));
    assert.equal(await models.notification.countDocuments({ 'meta.transferId': request._id, 'meta.status': 'ACCEPTED' }), 0);
    assert.equal(emitted.length, 0);
    await service.decide(toAdmin, request._id, { action: 'accept', classId: target._id });
    assert.equal(emitted.length, 1);
    assert.ok(await models.notification.findById(emitted[0]._id));
    await assert.rejects(service.decide(toAdmin, request._id, { action: 'accept', classId: target._id }), fails(409));
    assert.equal(emitted.length, 1);
  } finally {
    models.notification.insertMany = original;
    eventBus.off('notification.created', listener);
  }
});

test('no notifications are sent for cancelled or source-rejected requests', async () => {
  for (const action of ['cancel', 'reject']) {
    const pupil = await freshStudent();
    const request = await service.create(fromAdmin, { ...payload(), studentId: pupil._id });
    await service.decide(fromAdmin, request._id, { action, note: 'Trường đi dừng xử lý' });
    assert.equal(await models.notification.countDocuments({ 'meta.transferId': request._id }), 0);
  }
});

test('checks all school combinations based on the individual grade and intended level', async () => {
  const configurations = [
    ['PRIMARY'], ['SECONDARY'], ['HIGH'], ['PRIMARY', 'SECONDARY'],
    ['SECONDARY', 'HIGH'], ['PRIMARY', 'SECONDARY', 'HIGH'],
  ];
  const levels = ['PRIMARY', 'SECONDARY', 'HIGH'];
  const grades = [5, 9, 12];
  const schools = await models.school.create(configurations.map((educationLevels, index) => ({
    name: `Matrix ${index}`, code: `MATRIX-${index}`, subdomain: `matrix-${index}`,
    clusterId: from.clusterId, educationLevels,
  })));
  const destinations = await models.school.create(configurations.map((educationLevels, index) => ({
    name: `Destination ${index}`, code: `MATRIX-DEST-${index}`, subdomain: `matrix-dest-${index}`,
    clusterId: to.clusterId, educationLevels,
  })));
  const years = await models['academic-year'].create(schools.map(school => ({
    schoolId: school._id, name: '2026-2027', startDate: '2026-08-01', endDate: '2027-06-30',
  })));
  const pupils = [];
  for (const [index, school] of schools.entries()) {
    const classes = await models.class.create(configurations[index].map(level => ({
      schoolId: school._id, academicYearId: years[index]._id, name: level, gradeLevel: grades[levels.indexOf(level)],
    })));
    pupils.push(...await models.user.create(classes.map(classroom => ({
      name: `Pupil ${classroom.name}`,
      email: `${classroom._id}@test.invalid`, role: 'STUDENT', schoolId: school._id, classId: classroom._id,
    }))));
  }
  for (const [schoolIndex, destination] of destinations.entries()) {
    for (const [position, toEducationLevel] of levels.entries()) {
      const preview = await service.previewCreate({ role: 'SUPER_ADMIN' }, {
        ...payload(), studentIds: pupils.map(row => row._id), toSchoolId: destination._id, toEducationLevel,
      });
      assert.equal(preview.results.length, pupils.length);
      for (const [index, row] of preview.results.entries()) {
        const sourceLevel = pupils[index].name.split(' ')[1];
        const delta = position - levels.indexOf(sourceLevel);
        assert.equal(row.ok, configurations[schoolIndex].includes(toEducationLevel) && [0, 1].includes(delta),
          `${pupils[index].schoolId} / ${sourceLevel} → ${configurations[schoolIndex]} / ${toEducationLevel}`);
      }
    }
  }
});

test('submits a mixed batch directly, authorizes the destination principal, and supports deferred next-level placement', async () => {
  const year = await models['academic-year'].findOne({ schoolId: from._id });
  const middleClass = await models.class.create({ schoolId: from._id, academicYearId: year._id, name: '9A', gradeLevel: 9 });
  const middlePupil = await freshStudent();
  await models.user.updateOne({ _id: middlePupil._id }, { classId: middleClass._id });
  const lowerClass = await models.class.create({ schoolId: from._id, academicYearId: year._id, name: '5A', gradeLevel: 5 });
  const lowerPupil = await freshStudent();
  await models.user.updateOne({ _id: lowerPupil._id }, { classId: lowerClass._id });
  const subject = await models.subject.findOne({ schoolId: from._id });
  const poorResult = await models.grade.create({
    schoolId: from._id, studentId: middlePupil._id, academicYearId: year._id, classId: middleClass._id,
    subjectId: subject._id, teacherId: fromAdmin._id, semester: 2, scores: [{ type: 'MIDTERM', score: 1 }], average: 1,
  });
  const requestInput = { ...payload(), studentIds: [middlePupil._id, lowerPupil._id], toEducationLevel: 'HIGH' };
  const preview = await service.previewCreate(fromAdmin, requestInput);
  assert.equal(preview.succeeded, 1);
  assert.match(preview.results[1].reason, /vượt cấp/);
  const { results, succeeded, failed } = await service.createBatch(fromAdmin, requestInput);
  assert.equal(succeeded, 1);
  assert.equal(failed, 1);
  const id = results[0]._id;
  const detail = await service.detail(toAdmin, id);
  assert.equal(detail.status, 'PENDING');
  assert.ok(detail.sentAt);
  assert.equal(detail.fromEducationLevel, 'SECONDARY');
  assert.equal(detail.toEducationLevel, 'HIGH');
  assert.equal(detail.handover.grades[0].average, 1);
  assert.equal(await models.notification.countDocuments({ userId: toAdmin._id, 'meta.transferId': id, 'meta.status': 'PENDING' }), 1);
  assert.equal((await service.createBatch(fromAdmin, requestInput)).succeeded, 0);
  assert.equal(String((await models.user.findById(middlePupil._id)).schoolId), String(from._id));
  for (const actor of [fromAdmin, stranger, { role: 'SUPER_ADMIN' }, { role: 'CLUSTER_ADMIN', clusterId: to.clusterId }]) {
    await assert.rejects(service.decide(actor, id, { action: 'accept' }), fails(403));
    await assert.rejects(service.decide(actor, id, { action: 'reject', note: 'Không nhận' }), fails(403));
  }
  await assert.rejects(service.decide(toAdmin, id, { action: 'reject', note: ' ' }), fails(400));
  await service.decide(toAdmin, id, { action: 'start' });
  assert.equal((await service.detail(toAdmin, id)).status, 'IN_REVIEW');
  await assert.rejects(service.decide(toAdmin, id, { action: 'start' }), fails(409));
  const reception = { action: 'accept', ids: [id, new mongoose.Types.ObjectId()] };
  assert.equal((await service.previewDecisions(toAdmin, reception)).succeeded, 1);
  assert.equal((await service.decideBatch(toAdmin, reception)).succeeded, 1);
  const moved = await models.user.findById(middlePupil._id).select('+pendingSchoolTransferId');
  assert.equal(String(moved.schoolId), String(to._id));
  assert.equal(String(moved.pendingSchoolTransferId), String(id));
  assert.equal(moved.classId, null);
  assert.equal((await service.list(toAdmin, { unassigned: 'true', direction: 'incoming' })).total, 1);
  await assert.rejects(service.decide(fromAdmin, id, { action: 'cancel', note: 'Hủy' }), fails(409));
  await assert.rejects(service.decide(toAdmin, id, { action: 'assign', classId: target._id, gradeLevel: 9 }), fails(400));
  await assert.rejects(services['student-transfer'].transfer(toAdmin, moved, { schoolId: to._id, classId: target._id }, {
    transferReason: 'Chuyển lớp', transferSemester: 1,
  }), fails(409));
  await service.decide(toAdmin, id, { action: 'assign', classId: target._id });
  const placed = await service.detail(toAdmin, id);
  assert.equal(String(placed.toClassId._id), String(target._id));
  assert.equal(placed.toGradeLevel, 10);
  assert.deepEqual(placed.history.map(row => row.action), ['SUBMIT', 'START', 'ACCEPT', 'ASSIGN']);
  assert.equal(String((await models.grade.findById(poorResult._id)).schoolId), String(from._id));

  const next = await service.create(toAdmin, {
    ...payload(), studentId: middlePupil._id, toSchoolId: other._id, toEducationLevel: 'HIGH',
  });
  const secondHandover = (await service.detail(stranger, next._id)).handover;
  assert.equal(secondHandover.grades[0].average, 1);
  assert.equal(String(secondHandover.schoolHistory[0]._id), String(id));
  await service.decide(stranger, next._id, { action: 'accept' });
  assert.equal(String((await models.user.findById(middlePupil._id)).schoolId), String(other._id));
  assert.equal(String((await models.grade.findById(poorResult._id)).schoolId), String(from._id));
  const unassigned = await service.students(stranger, { educationLevel: 'HIGH' });
  assert.ok(unassigned.users.some(row => String(row._id) === String(middlePupil._id)));
  const back = await service.create(stranger, {
    ...payload(), studentId: middlePupil._id, toSchoolId: from._id, toEducationLevel: 'HIGH',
  });
  await service.decide(fromAdmin, back._id, { action: 'accept' });
  assert.ok((await service.detail(stranger, next._id)).placementClosedAt);
  assert.equal((await service.list(stranger, { unassigned: 'true', direction: 'incoming' })).total, 0);
});

test('bulk rejection and cancellation update each dossier once and notify the other school', async () => {
  const first = await freshStudent();
  const second = await freshStudent();
  const third = await freshStudent();
  const { results } = await service.createBatch(fromAdmin, {
    ...payload(), studentIds: [first._id, second._id, third._id], toEducationLevel: 'HIGH',
  });
  await service.decide(fromAdmin, results[2]._id, { action: 'cancel', note: 'Gia đình thay đổi kế hoạch' });
  assert.equal(await models.notification.countDocuments({ userId: toAdmin._id, 'meta.transferId': results[2]._id, 'meta.status': 'CANCELLED' }), 1);
  const rejected = await service.decideBatch(toAdmin, {
    ids: results.map(row => row._id), action: 'reject', note: 'Gia đình chưa nộp hồ sơ trực tiếp',
  });
  assert.equal(rejected.succeeded, 2);
  assert.equal(rejected.failed, 1);
  for (const [index, studentAccount] of [first, second].entries()) {
    const request = await service.detail(fromAdmin, results[index]._id);
    assert.equal(request.status, 'REJECTED');
    assert.equal(request.history.at(-1).note, 'Gia đình chưa nộp hồ sơ trực tiếp');
    assert.equal(String((await models.user.findById(studentAccount._id)).schoolId), String(from._id));
  }
});

test('principal can change the intended receiving level within the allowed transition and the decision is recorded', async () => {
  const pupil = await freshStudent();
  const classroom = await models.class.findOne({ schoolId: from._id, gradeLevel: 9 });
  await models.user.updateOne({ _id: pupil._id }, { classId: classroom._id });
  const request = await service.create(fromAdmin, {
    ...payload(), studentId: pupil._id, toEducationLevel: 'SECONDARY',
  });
  await assert.rejects(service.decide(toAdmin, request._id, { action: 'accept', toEducationLevel: 'PRIMARY' }), fails(400));
  const decision = {
    ids: [request._id], action: 'accept',
    assignments: { [String(request._id)]: { toEducationLevel: 'HIGH', classId: target._id } },
  };
  assert.equal((await service.previewDecisions(toAdmin, decision)).succeeded, 1);
  assert.equal((await service.decideBatch(toAdmin, decision)).succeeded, 1);
  const accepted = await service.detail(toAdmin, request._id);
  assert.equal(accepted.requestedEducationLevel, 'SECONDARY');
  assert.equal(accepted.toEducationLevel, 'HIGH');
  assert.equal(accepted.history[0].educationLevel, 'SECONDARY');
  assert.equal(accepted.history.at(-1).educationLevel, 'HIGH');
  assert.equal(accepted.toGradeLevel, 10);
});
