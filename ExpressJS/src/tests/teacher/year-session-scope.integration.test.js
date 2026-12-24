const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const XLSX = require('xlsx');
const { WebSocket } = require('ws');
process.env.JWT_SECRET = 'isolated-year-session-scope-test';
const f = require('../common/fixtures/business-fixture')();
const app = require('../../app');
const { attachMessageGateway } = require('../../config/realtime/realtime.config');
let server, origin, gateway, nextYear;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  gateway = attachMessageGateway(server, { heartbeatIntervalMs: 100 });
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}/v1/api`;
});
beforeEach(async () => {
  nextYear = await f.models['academic-year'].create({ schoolId: f.school._id, name: '2027-2028', startDate: '2027-08-01', endDate: '2028-07-01' });
});
after(async () => { gateway?.close(); if (server) await new Promise(resolve => server.close(resolve)); });
const headers = actor => ({ Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json' });
const call = async (actor, method, path, body) => {
  const r = await fetch(origin + path, { method, headers: headers(actor), body: body === undefined || method === 'GET' ? undefined : JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const reassign = async actor => {
  assert.equal((await call(f.admin, 'PUT', `/classes/${f.cls._id}`, { academicYearId: String(nextYear._id) })).status, 200);
  await f.models['teacher-assignment'].deleteMany({ teacherId: actor._id });
  assert.equal((await call(f.admin, 'POST', '/assignments', { teacherId: String(actor._id), classId: String(f.cls._id), subjectId: String(f.subject._id), academicYearId: String(nextYear._id) })).status, 201);
};
const attendance = (date, note, extra = {}) => f.models.attendance.create({ schoolId: f.school._id, classId: f.cls._id, subjectId: f.subject._id, teacherId: f.teacher._id, date, period: 1, records: [{ studentId: f.student._id, status: 'PRESENT', note }], ...extra });
const exported = async actor => {
  const r = await fetch(`${origin}/export/attendance`, { headers: headers(actor) }); assert.equal(r.status, 200);
  const book = XLSX.read(Buffer.from(await r.arrayBuffer()), { type: 'buffer' });
  return XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]]);
};
const waitEvent = (socket, type, timeoutMs = 3000) => new Promise((resolve, reject) => {
  const queued = socket.events.find(event => event.type === type);
  if (queued) return resolve(queued);
  const timeout = setTimeout(() => { socket.off('message', handle); reject(new Error(`No ${type} event`)); }, timeoutMs);
  const handle = bytes => {
    const event = JSON.parse(bytes.toString());
    if (event.type === type) { clearTimeout(timeout); socket.off('message', handle); resolve(event); }
  };
  socket.on('message', handle);
});
const connect = async (actor, ready = true) => {
  const r = await call(actor, 'POST', '/messages/realtime-ticket', {}); assert.equal(r.status, 200, r.EM);
  const socket = new WebSocket(`${origin.replace('http:', 'ws:').replace('/v1/api', '')}/v1/ws/messages?ticket=${encodeURIComponent(r.data.ticket)}`);
  socket.events = [];
  socket.on('message', bytes => socket.events.push(JSON.parse(bytes.toString())));
  await once(socket, 'open');
  if (ready) await waitEvent(socket, 'ready');
  return socket;
};
const waitClose = socket => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => { socket.off('close', handle); reject(new Error('Realtime session was not closed')); }, 3000);
  const handle = code => { clearTimeout(timeout); resolve(code); };
  socket.once('close', handle);
});

for (const role of ['SUBJECT_TEACHER', 'HOMEROOM_TEACHER']) {
  test(`${role}: new-year permissions exclude old attendance, timetable and makeup data without widening on query`, async () => {
    const actor = role === 'SUBJECT_TEACHER' ? f.otherTeacher : f.teacher;
    const old = await attendance('2026-09-07', 'Old private note');
    const fresh = await attendance('2027-09-06', 'Current note', { teacherId: actor._id });
    const table = await f.models.timetable.create({ schoolId: f.school._id, classId: f.cls._id, academicYearId: f.year._id, status: 'APPROVED', slots: [{ dayOfWeek: 1, period: 1, teacherId: f.teacher._id, subjectId: f.subject._id }] });
    const absence = await f.models['leave-request'].create({ schoolId: f.school._id, requesterId: f.teacher._id, type: 'TEACHER_ABSENCE', reason: 'Old absence', fromDate: '2026-09-07', toDate: '2026-09-07', status: 'APPROVED' });
    await f.models['leave-request'].create({ schoolId: f.school._id, requesterId: f.teacher._id, type: 'MAKEUP_CLASS', reason: 'Old makeup', fromDate: '2026-09-08', toDate: '2026-09-08', status: 'APPROVED', makeup: { absenceId: absence._id, timetableId: table._id, classId: f.cls._id, academicYearId: f.year._id, subjectId: f.subject._id, teacherId: f.teacher._id, originalDate: '2026-09-07', originalPeriod: 1, date: '2026-09-08', period: 2 } });
    await reassign(actor);
    const currentTable = await f.models.timetable.create({ schoolId: f.school._id, classId: f.cls._id, academicYearId: nextYear._id, status: 'APPROVED', slots: [{ dayOfWeek: 1, period: 1, teacherId: actor._id, subjectId: f.subject._id }] });
    assert.deepEqual((await call(actor, 'GET', '/attendance')).data.map(row => row._id), [String(fresh._id)]);
    assert.deepEqual((await exported(actor)).map(row => row.GhiChu), ['Current note']);
    assert.deepEqual((await call(actor, 'GET', '/attendance?date=2026-09-07')).data, []);
    assert.deepEqual((await call(actor, 'GET', `/timetables?academicYearId=${f.year._id}`)).data, []);
    assert.deepEqual((await call(actor, 'GET', '/timetables')).data.map(row => row._id), [String(currentTable._id)]);
    assert.deepEqual((await call(actor, 'GET', '/timetables/schedule?fromDate=2026-09-07&toDate=2026-09-08')).data, []);
    const currentSchedule = await call(actor, 'GET', '/timetables/schedule?fromDate=2027-09-06&toDate=2027-09-06');
    assert.equal(currentSchedule.data.length, 1); assert.equal(currentSchedule.data[0].timetableId, String(currentTable._id));
    const dashboard = await call(actor, 'GET', '/dashboard'); assert.equal(dashboard.data.analytics.attendance.total, 1);
    assert.equal((await call(f.admin, 'GET', '/attendance')).data.length, 2);
    assert.equal((await call(f.parent, 'GET', '/attendance')).data.length, 2);
    assert.equal((await f.models.attendance.findById(old._id)).records[0].note, 'Old private note');
    await f.models['teacher-assignment'].create({ schoolId: f.school._id, teacherId: actor._id, classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id });
    assert.equal((await call(actor, 'GET', '/attendance')).data.length, 2);
    const expectedTables = role === 'SUBJECT_TEACHER' ? [currentTable._id] : [table._id, currentTable._id];
    assert.deepEqual((await call(actor, 'GET', '/timetables')).data.map(row => row._id).sort(), expectedTables.map(String).sort());
  });

  test(`${role}: academic date scope includes canonical and legacy Vietnam boundary days only`, async () => {
    const actor = role === 'SUBJECT_TEACHER' ? f.otherTeacher : f.teacher;
    await reassign(actor);
    const cases = [
      ['2027-07-31T16:59:59.999Z', false], ['2027-07-31T17:00:00.000Z', true], ['2027-08-01T00:00:00.000Z', true],
      ['2028-07-01T00:00:00.000Z', true], ['2028-07-01T16:59:59.999Z', true], ['2028-07-01T17:00:00.000Z', false],
    ];
    for (const [date] of cases) await attendance(date, date);
    const expected = cases.filter(([, allowed]) => allowed).map(([date]) => date).sort();
    assert.deepEqual((await call(actor, 'GET', '/attendance')).data.map(row => row.records[0].note).sort(), expected);
    assert.deepEqual((await exported(actor)).map(row => row.GhiChu).sort(), expected);
  });
}

test('missing academic-year references cannot give teachers an unbounded attendance date range', async () => {
  await attendance('2026-09-07', 'Hidden after year removal');
  await f.models['academic-year'].deleteOne({ _id: f.year._id });
  assert.deepEqual((await call(f.teacher, 'GET', '/attendance')).data, []);
  assert.deepEqual(await exported(f.teacher), []);
});

for (const action of ['lock', 'reset']) {
  test(`realtime ${action}: existing connections close without receiving new metadata; other participants still receive events`, async () => {
    const receiver = await connect(f.otherTeacher), sender = await connect(f.teacher);
    try {
      const closed = waitClose(receiver);
      const changed = await call(f.admin, action === 'lock' ? 'PUT' : 'POST', action === 'lock' ? `/users/${f.otherTeacher._id}` : `/users/${f.otherTeacher._id}/reset-password`, action === 'lock' ? { status: 'INACTIVE' } : {});
      assert.equal(changed.status, 200, changed.EM);
      assert.equal((await call(f.otherTeacher, 'GET', '/messages')).status, 401);
      assert.equal((await call(f.otherTeacher, 'POST', '/messages/realtime-ticket', {})).status, 401);
      const received = waitEvent(sender, 'message.created');
      const sent = await call(f.teacher, 'POST', '/messages', { receiverId: String(f.otherTeacher._id), body: 'Synthetic event after revocation' }); assert.equal(sent.status, 201);
      assert.equal((await received).message._id, sent.data._id);
      assert.equal(await closed, 1008);
      assert.ok(!receiver.events.some(event => event.type === 'message.created'));
    } finally { receiver.terminate(); sender.terminate(); }
  });
}

test('idle realtime clients are revoked by heartbeat, without requiring a new message', async () => {
  const socket = await connect(f.otherTeacher);
  try {
    const closed = waitClose(socket);
    assert.equal((await call(f.admin, 'PUT', `/users/${f.otherTeacher._id}`, { status: 'SUSPENDED' })).status, 200);
    assert.equal(await closed, 1008);
    assert.ok(!socket.events.some(event => event.type === 'message.created'));
  } finally { socket.terminate(); }
});

test('healthy realtime clients survive multiple heartbeat cycles and retain live delivery', async () => {
  const socket = await connect(f.otherTeacher);
  try {
    await once(socket, 'ping'); await once(socket, 'ping'); await once(socket, 'ping');
    assert.equal(socket.readyState, WebSocket.OPEN);
    const received = waitEvent(socket, 'message.created');
    const sent = await call(f.teacher, 'POST', '/messages', { receiverId: String(f.otherTeacher._id), body: 'Healthy heartbeat' }); assert.equal(sent.status, 201);
    assert.equal((await received).message._id, sent.data._id);
  } finally { socket.terminate(); }
});

for (const change of [{ role: 'HOMEROOM_TEACHER' }, { schoolId: 'foreign' }]) {
  test(`realtime closes when account scope changes: ${Object.keys(change)[0]}`, async () => {
    const socket = await connect(f.otherTeacher);
    try {
      const closed = waitClose(socket);
      const data = change.schoolId ? { schoolId: String(f.foreignSchool._id) } : change;
      assert.equal((await call(f.superAdmin, 'PUT', `/users/${f.otherTeacher._id}`, data)).status, 200);
      assert.equal(await closed, 1008);
    } finally { socket.terminate(); }
  });
}

test('revocation during reconnect replay suppresses replay frames and the ready cursor', async () => {
  assert.equal((await call(f.teacher, 'POST', '/messages', { receiverId: String(f.otherTeacher._id), body: 'Missed message' })).status, 201);
  const realtime = f.services['message-realtime'], original = realtime.replayAfter;
  let unblock, entered;
  const gate = new Promise(resolve => { unblock = resolve; });
  const blocked = new Promise(resolve => { entered = resolve; });
  realtime.replayAfter = async (...args) => { entered(); await gate; return original(...args); };
  let socket;
  try {
    socket = await connect(f.otherTeacher, false);
    const closed = waitClose(socket);
    await blocked;
    assert.equal((await call(f.admin, 'PUT', `/users/${f.otherTeacher._id}`, { status: 'INACTIVE' })).status, 200);
    unblock();
    assert.equal(await closed, 1008);
    assert.deepEqual(socket.events, []);
  } finally { unblock(); realtime.replayAfter = original; socket?.terminate(); }
});
