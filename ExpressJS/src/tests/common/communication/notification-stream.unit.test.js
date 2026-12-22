const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const { setTimeout: pause } = require('node:timers/promises');
const { createNotificationStream } = require('../../../utils/common/communication/notification-stream.util');
const { sessionFor } = require('../../../utils/common/identity/session-snapshot.util');

const setup = (authenticateSession = async () => {}, options = {}) => {
  const eventBus = new EventEmitter(), req = new EventEmitter(), res = new EventEmitter();
  req.authSession = Object.freeze({ userId: 'synthetic-user', sessionVersion: 4, role: 'STUDENT', schoolId: 'school-a', clusterId: 'cluster-a' });
  res.chunks = []; res.status = () => res; res.set = () => res; res.flushHeaders = () => {};
  res.write = chunk => { res.chunks.push(chunk); return true; };
  res.end = () => { res.writableEnded = true; res.emit('close'); };
  res.destroy = () => { res.destroyed = true; res.emit('close'); };
  const handler = createNotificationStream({ eventBus, authenticateSession, ...options });
  return { eventBus, req, res, handler, notify: () => eventBus.emit('notification.created', { userId: req.authSession.userId, message: 'PRIVATE_QUEUED_CONTENT' }) };
};

test('notification stream requires a verified session and valid connection limits', async () => {
  const context = setup(); delete context.req.authSession;
  await assert.rejects(context.handler(context.req, context.res), error => error.statusCode === 401);
  for (const options of [{ heartbeatIntervalMs: 0 }, { maxStreamsPerUser: 0 }]) assert.throws(() => setup(undefined, options), RangeError);
  assert.deepEqual(context.res.chunks, []);
});

test('session snapshots retain authority without retaining credentials or mutable user state', () => {
  const user = { _id: 'user-a', role: 'STUDENT', schoolId: 'school-a', clusterId: 'cluster-a', security: { sessionVersion: 4, secret: 'synthetic-private' }, phone: 'private' };
  const snapshot = sessionFor(user); user.security.sessionVersion = 5; user.role = 'LIBRARIAN';
  assert.deepEqual(snapshot, { userId: 'user-a', sessionVersion: 4, role: 'STUDENT', schoolId: 'school-a', clusterId: 'cluster-a' });
  assert.equal(Object.isFrozen(snapshot), true);
});

test('revoked initial authority sends no SSE frame and does not attach a listener', async () => {
  const context = setup(async () => { throw new Error('unavailable'); });
  await assert.rejects(context.handler(context.req, context.res), /unavailable/);
  assert.deepEqual(context.res.chunks, []); assert.equal(context.eventBus.listenerCount('notification.created'), 0);
});

test('revocation between the opening check and ready frame closes without a ready frame', async () => {
  let checks = 0;
  const context = setup(async () => { if (++checks > 1) throw new Error('revoked'); });
  await context.handler(context.req, context.res);
  assert.equal(context.res.writableEnded, true); assert.deepEqual(context.res.chunks, []);
  assert.equal(context.eventBus.listenerCount('notification.created'), 0);
});

test('a client aborting during the opening lookup is not registered', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const context = setup(() => gate), opening = context.handler(context.req, context.res);
  context.req.aborted = true; release(); await opening;
  assert.deepEqual(context.res.chunks, []); assert.equal(context.eventBus.listenerCount('notification.created'), 0);
});

for (const fault of ['authority', 'write', 'ended', 'destroyed', 'end']) test(`notification stream closes and removes its dispatcher on ${fault} failure`, async () => {
  let unavailable = false;
  const context = setup(async () => { if (unavailable) throw new Error('storage unavailable'); });
  await context.handler(context.req, context.res);
  const removed = new Promise(resolve => context.eventBus.once('removeListener', name => { if (name === 'notification.created') resolve(); }));
  if (fault === 'authority' || fault === 'end') unavailable = true;
  if (fault === 'write') context.res.write = () => { throw new Error('socket unavailable'); };
  if (fault === 'ended') context.res.writableEnded = true;
  if (fault === 'destroyed') context.res.destroyed = true;
  if (fault === 'end') context.res.end = () => { throw new Error('end unavailable'); };
  context.notify(); await removed; await pause(0);
  assert.equal(context.eventBus.listenerCount('notification.created'), 0);
  assert.equal(context.res.chunks.some(chunk => chunk.includes('PRIVATE_QUEUED_CONTENT')), false);
  assert.equal(context.res.writableEnded || context.res.destroyed, true);
});

test('slow heartbeat lookups do not accumulate checks and pending events do not delay cleanup', async () => {
  let checks = 0, release, entered;
  const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
  const context = setup(async () => { if (++checks >= 3) { entered(); await gate; } }, { heartbeatIntervalMs: 10 });
  const watchdog = new AbortController();
  try {
    await context.handler(context.req, context.res);
    // These fake sockets do not keep Node 22 alive, while the production
    // heartbeat is intentionally unref'd. A bounded wait supplies that handle.
    await Promise.race([started, pause(1000, undefined, { signal: watchdog.signal }).then(() => {
      throw new Error('Notification heartbeat did not start');
    })]);
    await pause(40);
    assert.equal(checks, 3);
    context.notify(); context.req.emit('close');
    assert.equal(context.eventBus.listenerCount('notification.created'), 0);
    release(); await pause(0);
    assert.deepEqual(context.res.chunks, ['retry: 5000\n\n']);
  } finally {
    watchdog.abort(); context.req.emit('close'); release();
  }
});

test('unknown recipients are ignored and repeated close notifications are harmless', async () => {
  const context = setup(); await context.handler(context.req, context.res);
  context.eventBus.emit('notification.created', { userId: 'other-user', message: 'PRIVATE_OTHER_USER' });
  const closed = once(context.res, 'close'); context.res.destroy(); await closed;
  context.req.emit('close'); context.res.emit('close');
  assert.deepEqual(context.res.chunks, ['retry: 5000\n\n']); assert.equal(context.eventBus.listenerCount('notification.created'), 0);
});
