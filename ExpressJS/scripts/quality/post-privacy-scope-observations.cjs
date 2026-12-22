// Regression checks for the remediated SSE and guardian boundaries. Permanent
// session/guardian coverage also runs in the normal src/tests suite.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: pause } = require('node:timers/promises');
const jwt = require('jsonwebtoken');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const XLSX = require('xlsx');
Object.assign(process.env, { NODE_ENV: 'test', JWT_SECRET: 'isolated-post-privacy-audit', FILE_STORAGE_DRIVER: 'local', SMS_GATEWAY_URL: '', ZALO_GATEWAY_URL: '', PUSH_GATEWAY_URL: '' });
const f = require('../../src/tests/common/fixtures/business-fixture')();
const app = require('../../src/app');
let server, origin, storageRoot;
const streams = new Set();
before(async () => {
  storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'post-privacy-audit-'));
  process.env.FILE_LOCAL_ROOT = storageRoot;
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}/v1/api`;
});
after(async () => {
  await Promise.all([...streams].map(stream => stream.close()));
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  if (path.dirname(path.resolve(storageRoot)) === path.resolve(os.tmpdir()) && path.basename(storageRoot).startsWith('post-privacy-audit-')) await fs.rm(storageRoot, { recursive: true, force: true });
});
const tokens = new Map();
const headers = actor => {
  const key = String(actor._id);
  if (!tokens.has(key)) tokens.set(key, jwt.sign({ _id: actor._id }, process.env.JWT_SECRET));
  return { Authorization: `Bearer ${tokens.get(key)}` };
};
const call = async (actor, method, url, body) => {
  const response = await fetch(origin + url, { method, headers: { ...headers(actor), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, ...(await response.json()) };
};
const refs = () => ({ classId: String(f.cls._id), subjectId: String(f.subject._id), academicYearId: String(f.year._id) });
const send = async (receiver, marker) => {
  const result = await call(f.otherTeacher, 'POST', '/messages', { receiverId: String(receiver._id), body: marker });
  assert.equal(result.status, 201, result.EM);
};
const streamFor = async actor => {
  const controller = new AbortController();
  const response = await fetch(origin + '/notifications/stream', { headers: headers(actor), signal: controller.signal });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  const reader = response.body.getReader();
  let received = '', ended = false;
  const pump = (async () => {
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        received += Buffer.from(result.value).toString('utf8');
      }
    } catch (error) { if (!controller.signal.aborted) throw error; }
    finally { ended = true; }
  })();
  const stream = {
    text: () => received,
    ended: () => ended,
    closed: async () => {
      const deadline = Date.now() + 2000;
      while (!ended && Date.now() < deadline) await pause(10);
      assert.equal(ended, true, 'revoked SSE connection must close');
    },
    waitFor: async marker => {
      const deadline = Date.now() + 1500;
      while (!received.includes(marker) && !ended && Date.now() < deadline) await pause(10);
      assert.ok(received.includes(marker), `Expected SSE marker ${marker}`);
    },
    close: async () => {
      controller.abort(); await reader.cancel().catch(() => {}); await pump; streams.delete(stream);
    },
  };
  streams.add(stream); await stream.waitFor('retry: 5000');
  return stream;
};

test('CONTROL: SSE delivers own notifications and excludes a different recipient', async () => {
  const stream = await streamFor(f.teacher);
  try {
    await send(f.peer, 'SYNTHETIC_OTHER_RECIPIENT');
    await send(f.teacher, 'SYNTHETIC_OWN_NOTIFICATION');
    await stream.waitFor('SYNTHETIC_OWN_NOTIFICATION');
    assert.ok(!stream.text().includes('SYNTHETIC_OTHER_RECIPIENT'));
    assert.equal((await call(f.teacher, 'GET', '/notifications')).status, 200);
  } finally { await stream.close(); }
});

test('REGRESSION S1/lock: suspension closes the SSE connection without new notification content', async () => {
  const stream = await streamFor(f.teacher);
  try {
    assert.equal((await call(f.admin, 'PUT', `/users/${f.teacher._id}`, { status: 'SUSPENDED' })).status, 200);
    assert.equal((await call(f.teacher, 'GET', '/notifications')).status, 401);
    await send(f.teacher, 'SYNTHETIC_CONTENT_AFTER_ACCOUNT_LOCK');
    await stream.closed();
    assert.ok(!stream.text().includes('SYNTHETIC_CONTENT_AFTER_ACCOUNT_LOCK'));
  } finally { await stream.close(); }
});

test('REGRESSION S1/reset: password reset closes SSE without new notification content', async () => {
  const stream = await streamFor(f.teacher);
  try {
    const reset = await call(f.admin, 'POST', `/users/${f.teacher._id}/reset-password`, {});
    assert.equal(reset.status, 200, reset.EM);
    assert.equal((await call(f.teacher, 'GET', '/notifications')).status, 401);
    await send(f.teacher, 'SYNTHETIC_CONTENT_AFTER_SESSION_RESET');
    await stream.closed();
    assert.ok(!stream.text().includes('SYNTHETIC_CONTENT_AFTER_SESSION_RESET'));
  } finally { await stream.close(); }
});

test('REGRESSION S1/role: disabling a custom role also closes its existing SSE stream', async () => {
  const role = await call(f.superAdmin, 'POST', '/roles', { code: 'AUDIT_SSE_DISABLED', name: 'Synthetic stream role', level: 70, permissions: [] });
  assert.equal(role.status, 201, role.EM);
  const actor = await f.user('stream-custom-role', 'AUDIT_SSE_DISABLED');
  const stream = await streamFor(actor);
  try {
    const disabled = await call(f.superAdmin, 'PUT', `/roles/${role.data._id}`, { status: 'INACTIVE' }); assert.equal(disabled.status, 200, disabled.EM);
    assert.equal((await call(actor, 'GET', '/notifications')).status, 403);
    await send(actor, 'SYNTHETIC_CONTENT_AFTER_ROLE_DISABLED');
    await stream.closed();
    assert.ok(!stream.text().includes('SYNTHETIC_CONTENT_AFTER_ROLE_DISABLED'));
  } finally { await stream.close(); }
});

test('REGRESSION S2: stale parent links cannot reveal staff library loans after a child changes role', async () => {
  const librarian = await f.user('audit-librarian', 'LIBRARIAN');
  const book = await call(librarian, 'POST', '/library/books', { title: 'Synthetic staff material', quantity: 4 }); assert.equal(book.status, 201, book.EM);
  const borrow = note => call(librarian, 'POST', '/library/loans', { bookId: book.data._id, borrowerId: String(f.student._id), dueAt: '2027-06-01', note });
  const original = await borrow('SYNTHETIC_STUDENT_LOAN'); assert.equal(original.status, 201, original.EM);
  const before = await call(f.parent, 'GET', '/library/loans'); assert.equal(before.status, 200); assert.equal(before.data.length, 1);
  const changed = await call(f.admin, 'PUT', `/users/${f.student._id}`, { role: 'SUBJECT_TEACHER' }); assert.equal(changed.status, 200, changed.EM);
  assert.deepEqual(await f.services['data-scope'].personalStudentIds(f.parent), []);
  const roster = await call(f.parent, 'GET', `/classes/${f.cls._id}/students`); assert.equal(roster.status, 200); assert.deepEqual(roster.data, []);
  const staff = await borrow('SYNTHETIC_STAFF_LOAN_AFTER_ROLE_CHANGE'); assert.equal(staff.status, 201, staff.EM);
  const after = await call(f.parent, 'GET', '/library/loans'); assert.equal(after.status, 200);
  assert.deepEqual(after.data, []);
  const staffList = await call(librarian, 'GET', '/library/loans'); assert.equal(staffList.status, 200);
  assert.ok(staffList.data.some(row => row._id === staff.data._id));
  assert.equal(String((await f.models.user.findById(f.student._id)).role), 'SUBJECT_TEACHER');
});

test('CONTROL: unlinking a parent closes current grade, invoice, homework and library read scopes', async () => {
  const librarian = await f.user('unlink-librarian', 'LIBRARIAN');
  const book = await call(librarian, 'POST', '/library/books', { title: 'Synthetic linked child book' }); assert.equal(book.status, 201, book.EM);
  assert.equal((await call(librarian, 'POST', '/library/loans', { bookId: book.data._id, borrowerId: String(f.student._id), dueAt: '2027-06-01' })).status, 201);
  const grade = await call(f.teacher, 'POST', '/grades', { ...refs(), studentId: String(f.student._id), semester: 1, scores: [{ type: 'ORAL', score: 8 }] }); assert.ok([200, 201].includes(grade.status), grade.EM);
  const fee = await call(f.superAdmin, 'POST', '/fees', { schoolId: String(f.school._id), studentId: String(f.student._id), academicYearId: String(f.year._id), title: 'Synthetic unlink invoice', amount: 100, dueDate: '2027-06-01' }); assert.equal(fee.status, 201, fee.EM);
  const homework = await call(f.teacher, 'POST', '/homeworks', { ...refs(), title: 'Synthetic unlink homework', availableFrom: '2026-09-01', dueAt: '2027-05-31' }); assert.equal(homework.status, 201, homework.EM);
  assert.equal((await call(f.teacher, 'PATCH', `/homeworks/${homework.data._id}/publish`, {})).status, 200);
  for (const url of ['/grades', '/fees', '/homeworks', '/library/loans']) {
    const before = await call(f.parent, 'GET', url); assert.equal(before.status, 200, before.EM); assert.equal(before.data.length, 1, url);
  }
  assert.equal((await call(f.admin, 'PUT', `/users/${f.parent._id}`, { parentOf: [] })).status, 200);
  for (const url of ['/grades', '/fees', '/homeworks', '/library/loans']) {
    const after = await call(f.parent, 'GET', url); assert.equal(after.status, 200, after.EM); assert.deepEqual(after.data, [], url);
  }
});

test('CONTROL: unlinking a parent blocks real document bytes and transcript history and empties the exported grade workbook', async () => {
  const grade = await call(f.teacher, 'POST', '/grades', { ...refs(), studentId: String(f.student._id), semester: 1, scores: [{ type: 'ORAL', score: 8 }] }); assert.ok([200, 201].includes(grade.status), grade.EM);
  const form = new FormData();
  form.set('studentId', String(f.student._id)); form.set('title', 'Synthetic child document'); form.set('documentType', 'OTHER');
  form.set('file', new Blob(['SYNTHETIC_CHILD_DOCUMENT'], { type: 'text/plain' }), 'child-demo.txt');
  const uploaded = await fetch(origin + '/student-documents/upload', { method: 'POST', headers: headers(f.academic), body: form });
  assert.equal(uploaded.status, 201); const document = (await uploaded.json()).data;
  const download = () => fetch(origin + `/student-documents/${document._id}/download`, { headers: headers(f.parent) });
  const ownFile = await download(); assert.equal(ownFile.status, 200); assert.equal(await ownFile.text(), 'SYNTHETIC_CHILD_DOCUMENT');
  const certificateUrl = `/students/${f.student._id}/certificate/docx`;
  const certificate = await fetch(origin + certificateUrl, { headers: headers(f.parent) }); assert.equal(certificate.status, 200); assert.ok((await certificate.arrayBuffer()).byteLength > 100);
  const exportRows = async () => {
    const response = await fetch(origin + '/export/grades', { headers: headers(f.parent) }); assert.equal(response.status, 200);
    const workbook = XLSX.read(Buffer.from(await response.arrayBuffer()), { type: 'buffer' });
    return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
  };
  assert.equal((await exportRows())[0].HocSinh, f.student.name);
  assert.equal((await call(f.admin, 'PUT', `/users/${f.parent._id}`, { parentOf: [] })).status, 200);
  const deniedFile = await download(); assert.equal(deniedFile.status, 404); await deniedFile.text();
  const deniedCertificate = await fetch(origin + certificateUrl, { headers: headers(f.parent) }); assert.equal(deniedCertificate.status, 404); await deniedCertificate.text();
  const history = await call(f.parent, 'GET', `/students/${f.student._id}/transcript-history`); assert.equal(history.status, 404);
  assert.deepEqual(await exportRows(), []);
});
