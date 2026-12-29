const { test, before, beforeEach, afterEach, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'schedule-test-only-secret';
const app = require("../../../app");
const cache = require("../../../config/container").services["role-permission-cache"];
const { ROLE_PERMISSIONS } = require("../../../config/constants/permissions.config");
const { legacyPermissionsToEntries } = require("../../../config/constants/permission-catalog.config");
const Role = require("../../../models/admin/role.model");
const School = require("../../../models/admin/school.model");
const User = require("../../../models/admin/user.model");
const Class = require("../../../models/admin/class.model");
const Year = require("../../../models/admin/academic-year.model");
const Subject = require("../../../models/admin/subject.model");
const Assignment = require("../../../models/admin/teacher-assignment.model");
const Timetable = require("../../../models/admin/timetable.model");
const Leave = require("../../../models/common/scheduling/leave-request.model");
let mongo, server, origin, school, foreign, year, classes, subject, actors, tables;
const call = async (method, path, actor, body) => {
  const res = await fetch(`${origin}/v1/api${path}`, { method, headers: { Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, ...(await res.json()) };
};
const review = (id, status = 'APPROVED', actor = actors.admin) => call('PATCH', `/leave-requests/${id}/review`, actor, { status });
const calendar = (actor = actors.student, from = '2026-09-07', to = '2026-09-09', extra = '') => call('GET', `/timetables/schedule?fromDate=${from}&toDate=${to}${extra}`, actor);
const absence = async (actor = actors.teacher, from = '2026-09-07', to = from, approve = true) => {
  const res = await call('POST', '/leave-requests', actor, { type: 'TEACHER_ABSENCE', reason: 'Private medical reason', fromDate: from, toDate: to });
  assert.equal(res.status, 201, res.EM);
  if (approve) assert.equal((await review(res.data._id)).status, 200);
  return res.data;
};
const makeup = (absenceId, overrides = {}, actor = actors.teacher) => call('POST', '/leave-requests', actor, {
  type: 'MAKEUP_CLASS', reason: 'Make up lesson', fromDate: '2026-09-08', toDate: '2026-09-08',
  makeup: { absenceId, timetableId: String(tables[0]._id), originalDate: '2026-09-07', originalPeriod: 1, date: '2026-09-08', period: 4, room: 'R1', ...overrides },
});
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Role.create(Object.entries(ROLE_PERMISSIONS).map(([code, keys]) => ({ code, name: code, permissions: legacyPermissionsToEntries(keys) })));
  await Role.create({ code: 'NO_SCHEDULE', name: 'No schedule', permissions: [] });
  await cache.reload();
  school = await School.create({ name: 'Schedule School', code: 'SCH', subdomain: 'sch' });
  foreign = await School.create({ name: 'Foreign', code: 'FOR', subdomain: 'foreign' });
  year = await Year.create({ schoolId: school._id, name: '2026', startDate: '2026-01-01', endDate: '2026-12-31' });
  classes = await Class.create(['A', 'B', 'C'].map(name => ({ schoolId: school._id, academicYearId: year._id, name, gradeLevel: 10 })));
  subject = await Subject.create({ schoolId: school._id, name: 'Math', code: 'MATH' });
  actors = {};
  for (const [name, role] of Object.entries({ teacher: 'SUBJECT_TEACHER', other: 'SUBJECT_TEACHER', admin: 'SCHOOL_ADMIN', outsider: 'SCHOOL_ADMIN', student: 'STUDENT', peer: 'STUDENT', parent: 'PARENT', reader: 'NO_SCHEDULE' })) {
    actors[name] = await User.create({ name, email: `${name}@schedule.invalid`, role, schoolId: name === 'outsider' ? foreign._id : school._id, classId: name === 'student' ? classes[0]._id : name === 'peer' ? classes[1]._id : null });
  }
  actors.parent.parentOf = [actors.student._id]; await actors.parent.save();
  await Promise.all([Timetable.init(), Leave.init()]);
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(async testContext => {
  if (testContext.name !== 'automatic preview preserves locked lessons and publishes one source to class and teacher views') {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-09-01T00:00:00.000Z') });
  }
  await Leave.deleteMany({}); await Timetable.deleteMany({}); await Assignment.deleteMany({});
  await User.updateMany({}, { status: 'ACTIVE' });
  await Assignment.create([
    { teacherId: actors.teacher._id, classId: classes[0]._id },
    { teacherId: actors.other._id, classId: classes[1]._id },
  ].map(a => ({ ...a, schoolId: school._id, subjectId: subject._id, academicYearId: year._id })));
  tables = await Timetable.create([0, 1].map(i => ({ schoolId: school._id, academicYearId: year._id, classId: classes[i]._id, status: 'APPROVED', slots: (i ? [3] : [1, 2]).map(period => ({ dayOfWeek: 1, period, teacherId: (i ? actors.other : actors.teacher)._id, subjectId: subject._id, room: `R${i}` })) })));
});
afterEach(() => mock.timers.reset());
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); if (mongo) await mongo.stop(); });

test('teacher absence and makeup requests reject dates in the past', async () => {
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const absenceResponse = await call('POST', '/leave-requests', actors.teacher, {
    type: 'TEACHER_ABSENCE', reason: 'Late request', fromDate: yesterday, toDate: yesterday,
  });
  assert.equal(absenceResponse.status, 400);
  assert.match(absenceResponse.EM, /ngày đã qua/);

  const makeupResponse = await call('POST', '/leave-requests', actors.teacher, {
    type: 'MAKEUP_CLASS', reason: 'Late makeup', fromDate: yesterday, toDate: yesterday,
    makeup: { absenceId: String(new mongoose.Types.ObjectId()), timetableId: String(tables[0]._id), originalDate: '2026-09-07', originalPeriod: 1, date: yesterday, period: 4 },
  });
  assert.equal(makeupResponse.status, 400);
  assert.match(makeupResponse.EM, /không thể ở quá khứ/);
});

test('automatic preview preserves locked lessons and publishes one source to class and teacher views', async () => {
  const lesson = { subjectId: String(subject._id), teacherId: String(actors.teacher._id), room: 'R0' };
  const payload = {
    academicYearId: String(year._id), classId: String(classes[0]._id),
    revision: tables[0].updatedAt.toISOString(),
    plan: { days: [1, 2, 3], periods: 2, lessons: [{ ...lesson, count: 3 }] },
    slots: [{ ...lesson, dayOfWeek: 1, period: 2, locked: true }],
  };
  const preview = await call('POST', '/timetables/preview', actors.admin, { ...payload, generate: true });
  assert.equal(preview.status, 200, preview.EM);
  assert.equal(preview.data.missing.length, 0);
  assert.equal(new Set(preview.data.slots.map(slot => slot.dayOfWeek)).size, 3);
  assert.deepEqual(preview.data.slots.find(slot => slot.locked), payload.slots[0]);
  assert.equal((await Timetable.findById(tables[0]._id)).slots.length, 2);
  const saved = await call('POST', '/timetables', actors.admin, { ...payload, slots: preview.data.slots });
  assert.equal(saved.status, 200, saved.EM);
  const regenerated = await call('POST', '/timetables/preview', actors.admin, {
    academicYearId: payload.academicYearId, classId: payload.classId, generate: true,
  });
  assert.equal(regenerated.status, 200, regenerated.EM);
  assert.deepEqual(regenerated.data.slots.find(slot => slot.locked), payload.slots[0]);
  assert.equal((await call('POST', '/timetables', actors.admin, { ...payload, slots: preview.data.slots })).status, 409);
  assert.equal((await call('PATCH', `/timetables/${saved.data._id}/approve`, actors.admin, {})).status, 200);
  const classView = await calendar(actors.admin, undefined, undefined, `&classId=${classes[0]._id}`);
  const teacherView = await calendar(actors.admin, undefined, undefined, `&teacherId=${actors.teacher._id}`);
  assert.equal(classView.data.length, 3);
  assert.deepEqual(classView.data.map(row => row.key), teacherView.data.map(row => row.key));
});

test('impossible preview reports room conflict and rejects conflicting draft or off-assignment lesson', async () => {
  const lesson = { subjectId: String(subject._id), teacherId: String(actors.teacher._id), room: ' r1 ' };
  const payload = {
    academicYearId: String(year._id), classId: String(classes[0]._id),
    plan: { days: [1], periods: 3, lessons: [{ ...lesson, count: 3 }] },
  };
  const preview = await call('POST', '/timetables/preview', actors.admin, { ...payload, generate: true });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.slots.length, 2);
  assert.equal(preview.data.missing[0].count, 1);
  assert.ok(preview.data.missing[0].reasons.includes('Trùng phòng học'));
  const conflict = { ...lesson, dayOfWeek: 1, period: 3 };
  assert.equal((await call('POST', '/timetables', actors.admin, { ...payload, slots: [conflict] })).status, 409);
  assert.equal((await call('POST', '/timetables/preview', actors.admin, {
    ...payload, slots: [{ ...conflict, teacherId: String(actors.other._id) }],
  })).status, 409);
  assert.equal((await call('POST', '/timetables/preview', actors.student, payload)).status, 403);
  const saved = await call('POST', '/timetables', actors.admin, { ...payload, slots: preview.data.slots });
  assert.equal(saved.status, 200);
  assert.equal((await call('PATCH', `/timetables/${saved.data._id}/approve`, actors.admin, {})).status, 409);
  const secondSubject = await Subject.create({ schoolId: school._id, name: 'Art', code: 'ART' });
  await Assignment.create({
    schoolId: school._id, academicYearId: year._id, classId: classes[0]._id,
    teacherId: actors.teacher._id, subjectId: secondSubject._id,
  });
  const missingSubject = await call('POST', '/timetables/preview', actors.admin, { ...payload, generate: true });
  assert.equal(missingSubject.status, 409);
  assert.match(missingSubject.EM, /tất cả môn/);
  await Subject.deleteOne({ _id: secondSubject._id });
});

test('approval cancels only dated teacher lessons; pending/rejected requests and weekly template stay intact', async () => {
  const leave = await absence(actors.teacher, '2026-09-07', '2026-09-07', false);
  assert.ok((await calendar()).data.every(r => r.kind === 'REGULAR'));
  assert.equal((await review(leave._id)).status, 200);
  const result = await calendar();
  assert.equal(result.data.length, 2);
  assert.ok(result.data.every(r => r.kind === 'CANCELLED'));
  assert.ok(!JSON.stringify(result).includes('Private medical reason'));
  assert.ok((await calendar(actors.student, '2026-09-14', '2026-09-14')).data.every(r => r.kind === 'REGULAR'));
  assert.equal((await Timetable.findById(tables[0]._id)).slots.length, 2);
  assert.equal((await review(leave._id)).status, 409);
});
test('approved makeup adds a single dated lesson for student and parent with server-owned references', async () => {
  const leave = await absence();
  const res = await makeup(leave._id, { classId: classes[1]._id, teacherId: actors.other._id, subjectId: new mongoose.Types.ObjectId() });
  assert.equal(res.status, 201, res.EM);
  assert.equal(res.data.makeup.classId, String(classes[0]._id));
  assert.equal((await calendar()).data.filter(r => r.kind === 'MAKEUP').length, 0);
  assert.equal((await review(res.data._id)).status, 200);
  for (const actor of [actors.student, actors.parent]) {
    const rows = (await calendar(actor)).data;
    assert.equal(rows.filter(r => r.kind === 'MAKEUP').length, 1);
    assert.equal(rows.find(r => r.kind === 'MAKEUP').subjectId.name, 'Math');
  }
  assert.equal((await calendar(actors.peer)).data.filter(r => r.kind === 'MAKEUP').length, 0);
  assert.equal((await calendar(actors.outsider)).data.length, 0);
});
test('rejection and student absence do not change teacher timetable', async () => {
  const leave = await absence(actors.teacher, '2026-09-07', '2026-09-07', false);
  assert.equal((await review(leave._id, 'REJECTED')).status, 200);
  const student = await call('POST', '/leave-requests', actors.student, { type: 'STUDENT_ABSENCE', reason: 'Sick', fromDate: '2026-09-07', toDate: '2026-09-07' });
  assert.equal(student.status, 201);
  assert.equal((await review(student.data._id)).status, 200);
  assert.ok((await calendar()).data.every(r => r.kind === 'REGULAR'));
});
test('foreign review, wrong teacher source and forbidden schedule reads are denied', async () => {
  const leave = await absence();
  assert.equal((await review(leave._id, 'APPROVED', actors.outsider)).status, 404);
  assert.equal((await makeup(leave._id, {}, actors.other)).status, 409);
  assert.equal((await calendar(actors.reader)).status, 403);
  assert.equal((await calendar(actors.parent, '2026-09-07', '2026-09-09', `&classId=${classes[1]._id}`)).data.length, 0);
  assert.equal((await calendar(actors.teacher, '2026-09-07', '2026-09-09', `&classId=${classes[1]._id}`)).data.length, 0);
});

test('teacher and student timetable reads restrict both regular and dated results', async t => {
  const homeroom = await User.create({ name: 'Homeroom', email: 'homeroom@schedule.invalid', role: 'HOMEROOM_TEACHER', schoolId: school._id });
  await Class.updateOne({ _id: classes[0]._id }, { homeroomTeacherId: homeroom._id });
  t.after(async () => {
    await Class.updateOne({ _id: classes[0]._id }, { $unset: { homeroomTeacherId: 1 } });
    await User.deleteOne({ _id: homeroom._id });
  });
  const lessons = [
    { teacherId: actors.other._id, room: 'Other teacher class A' },
    { teacherId: homeroom._id, room: 'Homeroom class A' },
  ].map((lesson, index) => ({ ...lesson, subjectId: subject._id, dayOfWeek: 1, period: index + 3 }));
  await Timetable.updateOne({ _id: tables[0]._id }, {
    $set: { plan: { days: [1], periods: 5, lessons: lessons.map(lesson => ({ ...lesson, count: 1 })) } },
    $push: { slots: { $each: lessons } },
  });
  const regular = (actor, query = '') => call('GET', `/timetables${query ? `?${query}` : ''}`, actor);

  for (const teacher of [actors.teacher, homeroom]) {
    const timetable = await regular(teacher);
    assert.equal(timetable.status, 200);
    assert.deepEqual(timetable.data.map(row => row.classId._id), [String(classes[0]._id)]);
    assert.equal(timetable.data[0].plan, undefined);
    assert.deepEqual(timetable.data[0].slots.map(slot => slot.period), teacher === homeroom ? [4] : [1, 2]);
    const week = await calendar(teacher);
    assert.deepEqual(week.data.map(slot => slot.teacherId._id), timetable.data[0].slots.map(slot => slot.teacherId._id));
    assert.equal((await regular(teacher, `teacherId=${actors.other._id}`)).status, 403);
    assert.equal((await calendar(teacher, '2026-09-07', '2026-09-09', `&teacherId=${actors.other._id}`)).status, 403);
    assert.deepEqual((await regular(teacher, `classId=${classes[1]._id}`)).data, []);
  }
  const student = await regular(actors.student);
  assert.deepEqual(student.data.map(row => row.classId._id), [String(classes[0]._id)]);
  assert.deepEqual(student.data[0].slots.map(slot => slot.period), [1, 2, 3, 4]);
  assert.deepEqual((await calendar(actors.student)).data.map(slot => slot.period), [1, 2, 3, 4]);
  assert.deepEqual((await regular(actors.student, `classId=${classes[1]._id}`)).data, []);
  assert.deepEqual((await calendar(actors.student, '2026-09-07', '2026-09-09', `&classId=${classes[1]._id}`)).data, []);
  assert.equal((await regular(actors.admin)).data.length, 2);
  assert.equal((await regular(actors.reader)).status, 403);
});
test('structured dates, integer periods, school year and approved absence are required', async () => {
  const leave = await absence(actors.teacher, '2026-09-07', '2026-09-07', false);
  assert.equal((await makeup(leave._id)).status, 409);
  await review(leave._id);
  for (const fields of [{ date: '2026-02-30' }, { date: '2026-09-07' }, { period: 1.5 }, { originalPeriod: 0 }, { date: '2027-01-01' }, { date: '2026-09-08T00:00:00Z' }, { timetableId: 'oops' }]) {
    assert.equal((await makeup(leave._id, fields)).status, 400, JSON.stringify(fields));
  }
  assert.equal((await call('POST', '/leave-requests', actors.teacher, { type: 'MAKEUP_CLASS', reason: 'Legacy', fromDate: '2026-09-08', toDate: '2026-09-08', makeupProposal: 'Tuesday' })).status, 400);
  assert.equal((await calendar(actors.student, '2026-01-01', '2026-12-31')).status, 400);
});
test('revoked assignment and inactive teacher are rechecked at review', async () => {
  const leave = await absence(); const req = await makeup(leave._id);
  await Assignment.deleteMany({ teacherId: actors.teacher._id });
  assert.equal((await review(req.data._id)).status, 403);
  assert.equal((await Leave.findById(req.data._id)).status, 'PENDING');
});
test('a changed source timetable cannot approve a stale makeup request', async () => {
  const leave = await absence(); const req = await makeup(leave._id);
  await Timetable.updateOne({ _id: tables[0]._id }, { slots: [] });
  assert.equal((await review(req.data._id)).status, 409);
});
test('concurrent approval permits only one makeup for the same original lesson', async () => {
  const leave = await absence(); const a = await makeup(leave._id); const b = await makeup(leave._id, { date: '2026-09-09' });
  const results = await Promise.all([review(a.data._id), review(b.data._id)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(await Leave.countDocuments({ type: 'MAKEUP_CLASS', status: 'APPROVED' }), 1);
});
test('concurrent different source lessons cannot occupy the same class period', async () => {
  const leave = await absence(); const a = await makeup(leave._id); const b = await makeup(leave._id, { originalPeriod: 2, room: 'R0' });
  assert.deepEqual((await Promise.all([review(a.data._id), review(b.data._id)])).map(r => r.status).sort(), [200, 409]);
});
test('makeup checks recurring teacher, class and normalized room conflicts across classes', async () => {
  const leave = await absence();
  for (const collision of ['teacher', 'class', 'room']) {
    const target = collision === 'class' ? tables[0] : tables[1];
    const slot = { dayOfWeek: 2, period: 4, subjectId: subject._id, teacherId: collision === 'teacher' ? actors.teacher._id : actors.other._id, room: collision === 'room' ? ' r1 ' : 'other' };
    await Timetable.updateOne({ _id: target._id }, { $push: { slots: slot } });
    const req = await makeup(leave._id);
    assert.equal(req.status, 409, collision);
    await Timetable.updateOne({ _id: target._id }, { $pull: { slots: { dayOfWeek: 2 } } });
  }
});
test('teacher absence on destination day prevents makeup approval', async () => {
  const leave = await absence(); await absence(actors.teacher, '2026-09-08');
  const req = await makeup(leave._id);
  assert.equal(req.status, 409);
});

const partial = (slots, extra = {}, actor = actors.teacher) => call('POST', '/leave-requests', actor, {
  type: 'TEACHER_ABSENCE', reason: 'Specific lessons', fromDate: '2026-09-07', toDate: '2026-09-07',
  absenceScope: 'PERIODS', absenceSlots: slots.map(period => ({ timetableId: String(tables[0]._id), date: '2026-09-07', period })), ...extra,
});

test('partial absence cancels only selected lessons and cannot authorize makeup for another period', async () => {
  const req = await partial([1]); assert.equal(req.status, 201, req.EM);
  assert.equal((await calendar()).data.filter(s => s.kind === 'CANCELLED').length, 0);
  assert.equal((await review(req.data._id)).status, 200);
  const rows = (await calendar()).data.filter(s => String(s.teacherId._id) === String(actors.teacher._id));
  assert.deepEqual(rows.map(s => [s.period, s.kind]), [[1, 'CANCELLED'], [2, 'REGULAR']]);
  assert.equal((await makeup(req.data._id, { originalPeriod: 2 })).status, 409);
  const proposed = await makeup(req.data._id); assert.equal(proposed.status, 201, proposed.EM);
  assert.equal((await review(proposed.data._id)).status, 200);
});

test('partial absence supports multiple classes and derives class and subject from the approved timetable', async () => {
  await Assignment.create({ schoolId: school._id, academicYearId: year._id, teacherId: actors.teacher._id, classId: classes[2]._id, subjectId: subject._id });
  const another = await Timetable.create({ schoolId: school._id, academicYearId: year._id, classId: classes[2]._id, status: 'APPROVED', slots: [{ dayOfWeek: 1, period: 5, teacherId: actors.teacher._id, subjectId: subject._id }] });
  const req = await partial([], { absenceSlots: [
    { timetableId: String(tables[0]._id), date: '2026-09-07', period: 1, classId: String(classes[1]._id) },
    { timetableId: String(another._id), date: '2026-09-07', period: 5 },
  ] });
  assert.equal(req.status, 201, req.EM);
  assert.equal(req.data.absenceSlots[0].classId, String(classes[0]._id));
  assert.equal((await review(req.data._id)).status, 200);
  const rows = (await calendar(actors.teacher)).data;
  assert.deepEqual(rows.filter(s => s.kind === 'CANCELLED').map(s => s.period), [1, 5]);
  assert.equal(rows.find(s => s.period === 2).kind, 'REGULAR');
});

test('partial absence rejects malformed, duplicate, foreign, unscheduled and revoked selections', async () => {
  assert.equal((await partial([])).status, 400);
  assert.equal((await partial([1, 1])).status, 400);
  assert.equal((await partial([1.5])).status, 400);
  assert.equal((await partial([4])).status, 409);
  assert.equal((await partial([1], { absenceSlots: [null] })).status, 400);
  assert.equal((await partial([1], { absenceScope: 'BAD' })).status, 400);
  assert.equal((await partial([1], { fromDate: '2026-09-08', toDate: '2026-09-08' })).status, 400);
  assert.equal((await partial([1], {}, actors.other)).status, 409);
  assert.equal((await partial([1], {}, actors.outsider)).status, 403);
  await Assignment.deleteMany({ teacherId: actors.teacher._id });
  assert.equal((await partial([1])).status, 403);
  assert.equal(await Leave.countDocuments(), 0);
});

test('partial absence rechecks its source when approved and prevents overlapping approved requests', async () => {
  const a = await partial([1]), b = await partial([1]);
  assert.deepEqual((await Promise.all([review(a.data._id), review(b.data._id)])).map(r => r.status).sort(), [200, 409]);
  const stale = await partial([2]);
  await Timetable.updateOne({ _id: tables[0]._id }, { $pull: { slots: { period: 2 } } });
  assert.equal((await review(stale.data._id)).status, 409);
});

test('approved partial absence cannot be reused for a different subject moved into its original period', async () => {
  const req = await partial([1]); await review(req.data._id);
  const literature = await Subject.create({ schoolId: school._id, name: 'Literature', code: 'LIT_PARTIAL' });
  await Assignment.create({ schoolId: school._id, academicYearId: year._id, teacherId: actors.teacher._id, classId: classes[0]._id, subjectId: literature._id });
  await Timetable.updateOne({ _id: tables[0]._id }, { $set: { 'slots.0.subjectId': literature._id } });
  assert.equal((await makeup(req.data._id)).status, 409);
});

const availability = (absenceId, extra = {}, actor = actors.teacher) => call('POST', '/leave-requests/makeup-availability', actor, {
  absenceId, timetableId: String(tables[0]._id), originalDate: '2026-09-07', originalPeriod: 1, date: '2026-09-08', room: ' R1 ', ...extra,
});

test('makeup room choices are listed from fixed class and approved timetable rooms', async () => {
  const rooms = await call('GET', '/leave-requests/makeup-rooms', actors.teacher);
  assert.equal(rooms.status, 200, rooms.EM);
  assert.deepEqual(rooms.data, ['R0', 'R1']);
  assert.equal((await call('GET', '/leave-requests/makeup-rooms', actors.student)).status, 403);
});

test('makeup keeps the fixed class room when the timetable slot room is blank', async () => {
  await Class.updateOne({ _id: classes[0]._id }, { room: 'P101' });
  await Timetable.updateOne({ _id: tables[0]._id }, { $set: { 'slots.0.room': '' } });
  const source = await absence();
  const proposed = await makeup(source._id, { room: '' });
  assert.equal(proposed.status, 201, proposed.EM);
  assert.equal(proposed.data.makeup.room, 'P101');
});

test('makeup availability reports teacher, class and room conflicts without exposing other schedule details', async () => {
  const source = await absence();
  await Timetable.updateOne({ _id: tables[1]._id }, { $push: { slots: { dayOfWeek: 2, period: 4, teacherId: actors.teacher._id, subjectId: subject._id, room: 'r1' } } });
  await Timetable.updateOne({ _id: tables[0]._id }, { $push: { slots: { dayOfWeek: 2, period: 5, teacherId: actors.other._id, subjectId: subject._id, room: 'r2' } } });
  const preview = await availability(source._id);
  assert.equal(preview.status, 200, preview.EM); assert.equal(preview.data.length, 10);
  assert.deepEqual(preview.data[3].reasons, ['Giáo viên đã có lịch dạy', 'Phòng đã được sử dụng']);
  assert.deepEqual(preview.data[4].reasons, ['Lớp đã có lịch học']);
  assert.equal(preview.data[5].available, true);
  assert.deepEqual(Object.keys(preview.data[0]).sort(), ['available', 'period', 'reasons']);
  assert.equal((await makeup(source._id, { period: 4 })).status, 409);
  assert.equal((await availability(source._id, {}, actors.student)).status, 403);
  assert.equal((await availability(source._id, {}, actors.other)).status, 409);
  const changedRoom = await availability(source._id, { room: 'R0' });
  assert.deepEqual(changedRoom.data[3].reasons, ['Giáo viên đã có lịch dạy']);
});

test('availability and submission reflect only the selected absence period on the destination date', async () => {
  const source = await absence();
  await Timetable.updateOne({ _id: tables[0]._id }, { $push: { slots: { dayOfWeek: 2, period: 2, teacherId: actors.teacher._id, subjectId: subject._id } } });
  const destination = await partial([], { fromDate: '2026-09-08', toDate: '2026-09-08', absenceSlots: [{ timetableId: String(tables[0]._id), date: '2026-09-08', period: 2 }] });
  assert.equal((await review(destination.data._id)).status, 200);
  const preview = await availability(source._id);
  assert.equal(preview.data[1].available, false);
  assert.match(preview.data[1].reasons.join(), /xin nghỉ/);
  assert.equal(preview.data[3].available, true);
  const proposed = await makeup(source._id); assert.equal(proposed.status, 201, proposed.EM);
  assert.equal((await review(proposed.data._id)).status, 200);
});

test('makeup approval rechecks conflicts introduced after preview and submission', async () => {
  const source = await absence();
  assert.equal((await availability(source._id)).data[3].available, true);
  const proposed = await makeup(source._id); assert.equal(proposed.status, 201);
  await Timetable.updateOne({ _id: tables[1]._id }, { $push: { slots: { dayOfWeek: 2, period: 4, teacherId: actors.other._id, subjectId: subject._id, room: 'r1' } } });
  assert.equal((await review(proposed.data._id)).status, 409);
  assert.equal((await Leave.findById(proposed.data._id)).status, 'PENDING');
});

test('duplicate makeup is unavailable and cancellation makes its destination and source available again', async () => {
  const source = await absence(); const proposed = await makeup(source._id); await review(proposed.data._id);
  assert.ok((await availability(source._id)).data.every(c => !c.available));
  assert.equal((await makeup(source._id)).status, 409);
  assert.equal((await call('PATCH', `/leave-requests/${proposed.data._id}/cancel-makeup`, actors.admin, { note: 'Demo cancelled' })).status, 200);
  assert.equal((await availability(source._id)).data[3].available, true);
});
test('new absence cannot silently remove an approved makeup', async () => {
  const leave = await absence(); const req = await makeup(leave._id); await review(req.data._id);
  const second = await absence(actors.teacher, '2026-09-08', '2026-09-08', false);
  assert.equal((await review(second._id)).status, 409);
  assert.equal((await Leave.findById(second._id)).status, 'PENDING');
});
test('timetable approval rejects conflicts with another class and existing makeups', async () => {
  const leave = await absence(); const req = await makeup(leave._id); await review(req.data._id);
  await Timetable.updateOne({ _id: tables[1]._id }, { status: 'DRAFT', slots: [{ dayOfWeek: 2, period: 4, subjectId: subject._id, teacherId: actors.other._id, room: 'R1' }] });
  assert.equal((await call('PATCH', `/timetables/${tables[1]._id}/approve`, actors.admin, {})).status, 409);
  await Timetable.updateOne({ _id: tables[1]._id }, { slots: [{ dayOfWeek: 1, period: 1, subjectId: subject._id, teacherId: actors.teacher._id }] });
  assert.equal((await call('PATCH', `/timetables/${tables[1]._id}/approve`, actors.admin, {})).status, 409);
});
test('timetable rejects two subjects in one class period and fractional weekdays', async () => {
  const base = { classId: String(classes[0]._id), academicYearId: String(year._id), slots: [{ dayOfWeek: 1, period: 1, subjectId: String(subject._id), teacherId: String(actors.teacher._id) }] };
  assert.equal((await call('POST', '/timetables', actors.admin, { ...base, slots: [...base.slots, { ...base.slots[0], teacherId: String(actors.other._id) }] })).status, 400);
  assert.equal((await call('POST', '/timetables', actors.admin, { ...base, slots: [{ ...base.slots[0], dayOfWeek: 1.5 }] })).status, 400);
});
test('makeup remains visible while weekly template is being revised', async () => {
  const leave = await absence(); const req = await makeup(leave._id); await review(req.data._id);
  const saved = await call('POST', '/timetables', actors.admin, { academicYearId: String(year._id), classId: String(classes[0]._id), slots: [] });
  assert.equal(saved.status, 200, saved.EM);
  assert.equal((await calendar()).data.filter(r => r.kind === 'MAKEUP').length, 1);
});

test('approved makeup is linked to its cancelled lesson and can be rescheduled after review', async () => {
  const source = await absence();
  const original = await makeup(source._id);
  assert.equal((await review(original.data._id)).status, 200);
  const before = await calendar(actors.teacher, '2026-09-07', '2026-09-16');
  const cancelled = before.data.find(row => row.kind === 'CANCELLED' && row.absenceId === String(source._id));
  assert.equal(cancelled.makeupLeaveId, String(original.data._id));
  assert.equal(cancelled.makeupDate, '2026-09-08');
  assert.equal((await makeup(source._id, { date: '2026-09-15', period: 5 })).status, 409);
  const availabilityCheck = await call('POST', '/leave-requests/makeup-availability', actors.teacher, {
    ...original.data.makeup, date: '2026-09-15', room: 'R0', rescheduleLeaveId: String(original.data._id),
  });
  assert.equal(availabilityCheck.status, 200, availabilityCheck.EM);
  assert.equal(availabilityCheck.data[4].available, true);
  const changed = await call('POST', `/leave-requests/${original.data._id}/reschedule-makeup`, actors.teacher, {
    reason: 'Đổi lịch do trùng công tác', makeup: { date: '2026-09-15', period: 5, room: 'R0' },
  });
  assert.equal(changed.status, 201, changed.EM);
  assert.equal((await Leave.findById(original.data._id)).status, 'APPROVED');
  const pendingCalendar = await calendar(actors.teacher, '2026-09-07', '2026-09-16');
  assert.equal(pendingCalendar.data.find(row => row.kind === 'MAKEUP')?.reschedulePending, true);
  assert.equal((await call('POST', `/leave-requests/${original.data._id}/reschedule-makeup`, actors.teacher, {
    reason: 'Duplicate', makeup: { date: '2026-09-15', period: 6, room: 'R0' },
  })).status, 409);
  assert.equal((await review(changed.data._id)).status, 200);
  assert.equal((await Leave.findById(original.data._id)).status, 'CANCELLED');
  assert.equal((await Leave.findById(changed.data._id)).status, 'APPROVED');
  const after = await calendar(actors.teacher, '2026-09-07', '2026-09-16');
  const makeups = after.data.filter(row => row.kind === 'MAKEUP');
  assert.equal(makeups.length, 1);
  assert.equal(makeups[0].date, '2026-09-15');
  assert.equal(makeups[0].period, 5);
  const sourceOnly = await calendar(actors.teacher, '2026-09-07', '2026-09-07');
  assert.equal(sourceOnly.data.some(row => row.kind === 'MAKEUP'), false);
  assert.equal(sourceOnly.data.find(row => row.period === 1).makeupLeaveId, changed.data._id);
  assert.equal(sourceOnly.data.find(row => row.period === 2).makeupLeaveId, undefined);
});

test('rejecting a change keeps the approved makeup and past makeups cannot be moved', async () => {
  const source = await absence();
  const original = await makeup(source._id);
  assert.equal((await review(original.data._id)).status, 200);
  const requestChange = () => call('POST', `/leave-requests/${original.data._id}/reschedule-makeup`, actors.teacher, {
    reason: 'Change date', makeup: { date: '2026-09-15', period: 5, room: 'R0' },
  });
  const changed = await requestChange();
  assert.equal(changed.status, 201, changed.EM);
  assert.equal((await review(changed.data._id, 'REJECTED')).status, 200);
  const result = await calendar(actors.teacher, '2026-09-07', '2026-09-16');
  const scheduled = result.data.filter(row => row.kind === 'MAKEUP');
  assert.deepEqual(scheduled.map(row => row.leaveId), [original.data._id]);
  assert.equal(!!scheduled[0].reschedulePending, false);
  mock.timers.setTime(Date.parse('2026-09-09T00:00:00Z'));
  const tooLate = await requestChange();
  assert.equal(tooLate.status, 409);
  assert.match(tooLate.EM, /đã qua/);
});

test('concurrent absence and makeup approvals cannot leave a teacher booked on an approved day off', async () => {
  const source = await absence(); const req = await makeup(source._id);
  const dayOff = await absence(actors.teacher, '2026-09-08', '2026-09-08', false);
  const results = await Promise.all([review(req.data._id), review(dayOff._id)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
});
test('concurrent weekly timetable and makeup approvals share the same conflict boundary', async () => {
  const source = await absence(); const req = await makeup(source._id);
  await Timetable.updateOne({ _id: tables[1]._id }, { status: 'DRAFT', slots: [{ dayOfWeek: 2, period: 4, subjectId: subject._id, teacherId: actors.other._id, room: 'R1' }] });
  const results = await Promise.all([review(req.data._id), call('PATCH', `/timetables/${tables[1]._id}/approve`, actors.admin, {})]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
});
test('concurrent weekly approvals cannot double-book a teacher across classes', async () => {
  const slots = [{ dayOfWeek: 2, period: 4, subjectId: subject._id, teacherId: actors.teacher._id }];
  await Timetable.updateMany({}, { status: 'DRAFT', slots });
  const results = await Promise.all(tables.map(t => call('PATCH', `/timetables/${t._id}/approve`, actors.admin, {})));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
});
test('inactive teacher cannot approve an already-submitted makeup', async () => {
  const leave = await absence(); const req = await makeup(leave._id);
  await User.updateOne({ _id: actors.teacher._id }, { status: 'INACTIVE' });
  assert.equal((await review(req.data._id)).status, 403);
});
test('approved legacy text-only makeup remains readable but cannot become an inferred schedule', async () => {
  const legacy = await Leave.create({ schoolId: school._id, requesterId: actors.teacher._id, type: 'MAKEUP_CLASS', reason: 'Legacy', fromDate: '2026-09-08', toDate: '2026-09-08', makeupProposal: 'Tuesday period four' });
  assert.equal((await review(legacy._id)).status, 400);
  assert.equal((await review(legacy._id, 'REJECTED')).status, 200);
  assert.equal((await calendar()).data.filter(r => r.kind === 'MAKEUP').length, 0);
});
test('weekly collision rules consider overlapping years but allow disjoint year ranges', async () => {
  await Timetable.updateOne({ _id: tables[1]._id }, { status: 'DRAFT', slots: [{ dayOfWeek: 1, period: 1, subjectId: subject._id, teacherId: actors.teacher._id }] });
  const laterYear = await Year.create({ schoolId: school._id, name: '2027', startDate: '2027-01-01', endDate: '2027-12-31' });
  const laterClass = await Class.create({ schoolId: school._id, academicYearId: laterYear._id, name: '2027-A', gradeLevel: 10 });
  await Timetable.updateOne({ _id: tables[1]._id }, { academicYearId: laterYear._id, classId: laterClass._id });
  assert.equal((await call('PATCH', `/timetables/${tables[1]._id}/approve`, actors.admin, {})).status, 200);
});
test('an absent teacher frees the dated class/room slot while the recurring template stays reserved', async () => {
  const source = await absence();
  await Timetable.updateOne({ _id: tables[1]._id }, { $push: { slots: { dayOfWeek: 2, period: 4, subjectId: subject._id, teacherId: actors.other._id, room: 'R1' } } });
  await absence(actors.other, '2026-09-08');
  const req = await makeup(source._id);
  assert.equal((await review(req.data._id)).status, 200);
});
test('school and year filters cannot override parent and teacher scoping on makeup rows', async () => {
  const source = await absence(); const req = await makeup(source._id); await review(req.data._id);
  for (const actor of [actors.parent, actors.teacher]) {
    const foreign = await calendar(actor, '2026-09-08', '2026-09-08', `&schoolId=${actors.outsider.schoolId}`);
    assert.equal(foreign.data.length, 0);
    const otherClass = await calendar(actor, '2026-09-08', '2026-09-08', `&classId=${classes[1]._id}`);
    assert.equal(otherClass.data.length, 0);
  }
  const teacherRows = await calendar(actors.teacher, '2026-09-08', '2026-09-08');
  assert.equal(teacherRows.status, 200);
  assert.equal(teacherRows.data.length, 1);
  assert.equal(teacherRows.data[0].teacherId.email, undefined);
});

test('operator cancellation preserves approval history, frees slot and allows a replacement request', async () => {
  const source = await absence(); const req = await makeup(source._id); await review(req.data._id);
  const cancelled = await call('PATCH', `/leave-requests/${req.data._id}/cancel-makeup`, actors.admin, { note: 'Room unavailable' });
  assert.equal(cancelled.status, 200, cancelled.EM);
  assert.equal(cancelled.data.status, 'CANCELLED');
  assert.equal(cancelled.data.reviewedBy, String(actors.admin._id));
  assert.equal(cancelled.data.cancelledBy, String(actors.admin._id));
  assert.equal(cancelled.data.cancellationNote, 'Room unavailable');
  assert.equal((await calendar()).data.filter(r => r.kind === 'MAKEUP').length, 0);
  assert.equal((await review(req.data._id)).status, 409);
  const replacement = await makeup(source._id, { date: '2026-09-09' });
  assert.equal((await review(replacement.data._id)).status, 200);
  const dayOff = await absence(actors.teacher, '2026-09-08');
  assert.ok(dayOff._id);
});
test('cancellation requires reviewer permissions, tenant scope, an approved makeup and a reason', async () => {
  const source = await absence(); const req = await makeup(source._id); await review(req.data._id);
  const path = `/leave-requests/${req.data._id}/cancel-makeup`;
  assert.equal((await call('PATCH', path, actors.teacher, { note: 'No' })).status, 403);
  assert.equal((await call('PATCH', path, actors.outsider, { note: 'No' })).status, 404);
  assert.equal((await call('PATCH', path, actors.admin, { note: ' ' })).status, 400);
  assert.equal((await call('PATCH', `/leave-requests/${source._id}/cancel-makeup`, actors.admin, { note: 'No' })).status, 409);
  const results = await Promise.all([call('PATCH', path, actors.admin, { note: 'Changed' }), call('PATCH', path, actors.admin, { note: 'Changed again' })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
});
test('a successfully approved weekly timetable cannot be approved a second time', async () => {
  await Timetable.updateOne({ _id: tables[0]._id }, { status: 'DRAFT' });
  assert.equal((await call('PATCH', `/timetables/${tables[0]._id}/approve`, actors.admin, {})).status, 200);
  assert.equal((await call('PATCH', `/timetables/${tables[0]._id}/approve`, actors.admin, {})).status, 409);
});

test('timetable effectiveFrom and effectiveTo restrict projection window', async () => {
  await Timetable.updateOne({ _id: tables[0]._id }, { effectiveFrom: new Date('2026-09-08') });
  const before = await calendar(actors.student, '2026-09-07', '2026-09-07');
  assert.equal(before.data.length, 0);
  const after = await calendar(actors.student, '2026-09-14', '2026-09-14');
  assert.equal(after.data.length, 2);
  assert.ok(after.data.every(r => r.kind === 'REGULAR'));
});

