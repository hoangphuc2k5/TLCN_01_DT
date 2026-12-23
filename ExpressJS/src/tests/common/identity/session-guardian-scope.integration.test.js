const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: pause } = require('node:timers/promises');
const express = require('express');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'isolated-session-guardian-regression';
const f = require('../fixtures/business-fixture')();
const app = require('../../../app');
const eventBus = require('../../../config/container').eventBus;
const authenticate = require('../../../middleware/common/security/auth.middleware');
const tenant = require('../../../middleware/common/security/tenant.middleware');
const asyncHandler = require('../../../utils/common/http/async-handler.util');
const { createNotificationStream } = require('../../../utils/common/communication/notification-stream.util');
const clients = new Set(), tokens = new Map();
let server, fastServer, origin, fastOrigin;
before(async () => {
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}/v1/api`;
  const fastApp = express();
  fastApp.get('/notifications/stream', authenticate, tenant, asyncHandler(createNotificationStream({ eventBus,
    authenticateSession: session => f.services['message-realtime'].authenticateSession(session), heartbeatIntervalMs: 50 })));
  fastServer = fastApp.listen(0, '127.0.0.1'); await new Promise(resolve => fastServer.once('listening', resolve));
  fastOrigin = `http://127.0.0.1:${fastServer.address().port}`;
});
after(async () => {
  await Promise.all([...clients].map(client => client.close()));
  for (const instance of [server, fastServer]) if (instance) { instance.closeAllConnections(); await new Promise(resolve => instance.close(resolve)); }
});
const headers = (actor, version = 0) => {
  const key = String(actor._id);
  if (!tokens.has(key)) tokens.set(key, jwt.sign({ _id: actor._id, sessionVersion: version }, process.env.JWT_SECRET));
  return { Authorization: `Bearer ${tokens.get(key)}` };
};
const call = async (actor, method, url, body) => {
  const response = await fetch(origin + url, { method, headers: { ...headers(actor), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, ...(await response.json()) };
};
const until = async condition => {
  const deadline = Date.now() + 3000;
  while (!condition() && Date.now() < deadline) await pause(10);
  assert.ok(condition(), 'stream condition did not complete');
};
const connect = async (actor, { fast = false, version = 0 } = {}) => {
  const controller = new AbortController();
  const response = await fetch((fast ? fastOrigin : origin) + '/notifications/stream', { headers: headers(actor, version), signal: controller.signal });
  assert.equal(response.status, 200);
  const reader = response.body.getReader(); let text = '', ended = false;
  const pump = (async () => {
    try { while (true) { const chunk = await reader.read(); if (chunk.done) break; text += Buffer.from(chunk.value).toString('utf8'); } }
    catch (error) { if (!controller.signal.aborted) throw error; }
    finally { ended = true; }
  })();
  const client = { text: () => text, ended: () => ended,
    wait: marker => until(() => text.includes(marker)), closed: () => until(() => ended),
    close: async () => { controller.abort(); await reader.cancel().catch(() => {}); await pump; clients.delete(client); },
  };
  clients.add(client); await client.wait('retry: 5000'); return client;
};
const send = async (receiver, marker, sender = f.otherTeacher) => {
  const result = await call(sender, 'POST', '/messages', { receiverId: String(receiver._id), body: marker }); assert.equal(result.status, 201, result.EM);
};

test('Vercel notification streams finish without attaching a dispatcher and still require authentication', async () => {
  const previous = process.env.VERCEL;
  const baseline = eventBus.listenerCount('notification.created');
  process.env.VERCEL = '1';
  try {
    const response = await fetch(origin + '/notifications/stream', { headers: headers(f.teacher) });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(await response.text(), '');
    assert.equal(eventBus.listenerCount('notification.created'), baseline);
    const anonymous = await fetch(origin + '/notifications/stream');
    assert.equal(anonymous.status, 401);
    await anonymous.text();
  } finally {
    if (previous === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous;
  }
});

test('healthy nonzero-version SSE sessions retain ordered own events across heartbeats and clean up their shared dispatcher', async () => {
  await f.models.user.updateOne({ _id: f.teacher._id }, { 'security.sessionVersion': 7 });
  const baseline = eventBus.listenerCount('notification.created');
  const teacher = await connect(f.teacher, { fast: true, version: 7 });
  const parent = await connect(f.parent, { fast: true });
  try {
    assert.equal(eventBus.listenerCount('notification.created'), baseline + 1);
    await send(f.teacher, 'FIRST_OWN_EVENT'); await send(f.teacher, 'SECOND_OWN_EVENT'); await send(f.parent, 'OTHER_RECIPIENT_EVENT');
    await teacher.wait('SECOND_OWN_EVENT'); await parent.wait('OTHER_RECIPIENT_EVENT');
    await until(() => (teacher.text().match(/: heartbeat/g) || []).length >= 2);
    assert.ok(teacher.text().indexOf('FIRST_OWN_EVENT') < teacher.text().indexOf('SECOND_OWN_EVENT'));
    assert.ok(!teacher.text().includes('OTHER_RECIPIENT_EVENT')); assert.equal(teacher.ended(), false);
  } finally { await teacher.close(); await parent.close(); }
  await until(() => eventBus.listenerCount('notification.created') === baseline);
});

test('suspension closes the real SSE endpoint before new content while another user stays connected', async () => {
  const revoked = await connect(f.teacher), healthy = await connect(f.parent);
  try {
    assert.equal((await call(f.admin, 'PUT', `/users/${f.teacher._id}`, { status: 'SUSPENDED' })).status, 200);
    assert.equal((await call(f.teacher, 'GET', '/notifications')).status, 401);
    await send(f.teacher, 'PRIVATE_AFTER_LOCK'); await send(f.parent, 'STILL_AUTHORIZED');
    await revoked.closed(); await healthy.wait('STILL_AUTHORIZED');
    assert.ok(!revoked.text().includes('PRIVATE_AFTER_LOCK')); assert.equal(healthy.ended(), false);
  } finally { await revoked.close(); await healthy.close(); }
});

test('password reset closes the real SSE endpoint instead of delivering queued notification content', async () => {
  const client = await connect(f.teacher);
  try {
    assert.equal((await call(f.admin, 'POST', `/users/${f.teacher._id}/reset-password`, {})).status, 200);
    assert.equal((await call(f.teacher, 'GET', '/notifications')).status, 401);
    await send(f.teacher, 'PRIVATE_AFTER_PASSWORD_RESET'); await client.closed();
    assert.ok(!client.text().includes('PRIVATE_AFTER_PASSWORD_RESET'));
  } finally { await client.close(); }
});

test('disabling a custom role closes existing SSE before a new notification', async () => {
  const role = await call(f.superAdmin, 'POST', '/roles', { code: 'SSE_REGRESSION_ROLE', name: 'Synthetic SSE role', level: 70, permissions: [] }); assert.equal(role.status, 201, role.EM);
  const actor = await f.user('sse-custom', 'SSE_REGRESSION_ROLE'), client = await connect(actor);
  try {
    assert.equal((await call(f.superAdmin, 'PUT', `/roles/${role.data._id}`, { status: 'INACTIVE' })).status, 200);
    assert.equal((await call(actor, 'GET', '/notifications')).status, 403);
    await send(actor, 'PRIVATE_AFTER_ROLE_DISABLED'); await client.closed();
    assert.ok(!client.text().includes('PRIVATE_AFTER_ROLE_DISABLED'));
  } finally { await client.close(); }
});

test('heartbeat revokes an idle SSE session without waiting for another notification', async () => {
  const client = await connect(f.teacher, { fast: true });
  try {
    assert.equal((await call(f.admin, 'PUT', `/users/${f.teacher._id}`, { status: 'SUSPENDED' })).status, 200);
    await client.closed();
  } finally { await client.close(); }
});

for (const change of ['role', 'schoolId']) test(`heartbeat closes old SSE after ${change} changes and fresh HTTP uses the new authority`, async () => {
  const client = await connect(f.teacher, { fast: true });
  try {
    const body = change === 'role' ? { role: 'LIBRARIAN' } : { schoolId: String(f.foreignSchool._id) };
    const result = await call(f.superAdmin, 'PUT', `/users/${f.teacher._id}`, body); assert.equal(result.status, 200, result.EM);
    await client.closed(); assert.equal((await call(f.teacher, 'GET', '/notifications')).status, 200);
  } finally { await client.close(); }
});

test('revocation during an in-flight check suppresses both queued notifications', async () => {
  const realtime = f.services['message-realtime'], original = realtime.authenticateSession;
  const client = await connect(f.teacher);
  let release, checking;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { checking = resolve; });
  let intercepted = false;
  realtime.authenticateSession = async session => {
    if (session.userId === String(f.teacher._id) && !intercepted) { intercepted = true; checking(); await gate; }
    return original(session);
  };
  try {
    await send(f.teacher, 'FIRST_PENDING_PRIVATE'); await started; await send(f.teacher, 'SECOND_PENDING_PRIVATE');
    assert.equal((await call(f.admin, 'PUT', `/users/${f.teacher._id}`, { status: 'SUSPENDED' })).status, 200);
    release(); await client.closed(); assert.ok(!client.text().includes('PENDING_PRIVATE'));
  } finally { release(); realtime.authenticateSession = original; await client.close(); }
});

test('SSE keeps its per-user limit and releases a slot after disconnect', async () => {
  const opened = [];
  try {
    for (let index = 0; index < 5; index++) opened.push(await connect(f.teacher));
    const limited = await fetch(origin + '/notifications/stream', { headers: headers(f.teacher) }); assert.equal(limited.status, 429); await limited.text();
    await opened.pop().close(); opened.push(await connect(f.teacher));
  } finally { await Promise.all(opened.map(client => client.close())); }
});

test('parent loans retain an eligible sibling but exclude old and new staff loans after a child changes role', async () => {
  const librarian = await f.user('guardian-librarian', 'LIBRARIAN');
  assert.equal((await call(f.admin, 'PUT', `/users/${f.parent._id}`, { parentOf: [String(f.student._id), String(f.peer._id)] })).status, 200);
  const book = await call(librarian, 'POST', '/library/books', { title: 'Synthetic guardian book', quantity: 5 }); assert.equal(book.status, 201);
  const borrow = async (actor, note) => { const result = await call(librarian, 'POST', '/library/loans', { bookId: book.data._id, borrowerId: String(actor._id), dueAt: '2027-06-01', note }); assert.equal(result.status, 201, result.EM); return result.data; };
  await borrow(f.student, 'FORMER_STUDENT_LOAN'); const sibling = await borrow(f.peer, 'ELIGIBLE_SIBLING_LOAN');
  assert.equal((await call(f.parent, 'GET', '/library/loans')).data.length, 2);
  assert.equal((await call(f.admin, 'PUT', `/users/${f.student._id}`, { role: 'SUBJECT_TEACHER' })).status, 200);
  const staff = await borrow(f.student, 'NEW_STAFF_LOAN');
  const parent = await call(f.parent, 'GET', '/library/loans'); assert.equal(parent.status, 200); assert.deepEqual(parent.data.map(row => row._id), [sibling._id]);
  assert.ok((await call(librarian, 'GET', '/library/loans')).data.some(row => row._id === staff._id));
  const own = await call(f.peer, 'GET', '/library/loans'); assert.equal(own.status, 200); assert.deepEqual(own.data.map(row => row._id), [sibling._id]);
  assert.equal((await call(f.admin, 'PUT', `/users/${f.parent._id}`, { parentOf: [] })).status, 200);
  assert.deepEqual((await call(f.parent, 'GET', '/library/loans')).data, []);
});
