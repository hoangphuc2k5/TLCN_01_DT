const { test } = require('node:test');
const assert = require('node:assert/strict');
const JobWorker = require('../../../services/common/platform/job-worker.service');
const JobHandler = require('../../../services/common/platform/job-handler.service');
const NotificationDelivery = require('../../../services/common/communication/notification-delivery.service');
const MailService = require('../../../services/common/communication/mail.service');
const nodemailer = require('nodemailer');

function env(t, changes) {
  const previous = Object.fromEntries(Object.keys(changes).map(key => [key, process.env[key]]));
  Object.assign(process.env, changes);
  t.after(() => { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
}

for (const failedHeartbeat of [false, true]) test(`worker never completes a job after a ${failedHeartbeat ? 'failed' : 'lost'} lease and skips overlapping heartbeats`, async t => {
  env(t, { JOB_LEASE_MS: '3000' });
  t.mock.timers.enable({ apis: ['setInterval'] });
  let heartbeats = 0;
  let release;
  const heartbeat = new Promise((resolve, reject) => { release = () => failedHeartbeat ? reject(new Error('storage outage')) : resolve(false); });
  const outcomes = [];
  const worker = new JobWorker({ services: {
    job: { claim: async () => ({ kind: 'WORK' }), heartbeat: async () => { heartbeats += 1; return heartbeat; }, complete: async () => outcomes.push('complete'), fail: async () => outcomes.push('fail') },
    'job-handler': { WORK: async () => {
      t.mock.timers.tick(1000);
      t.mock.timers.tick(1000);
      assert.equal(heartbeats, 1);
      release();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      if (failedHeartbeat) throw new Error('handler also failed');
      return { outcome: 'DONE' };
    } },
  }, logger: { error: () => {} } });
  assert.equal(await worker.runOnce(), true);
  assert.deepEqual(outcomes, []);
});

test('worker run processes work, stops on abort and logs dispatch failure without swallowing unrelated timer errors', async t => {
  env(t, { JOB_POLL_MS: '100' });
  const controller = new AbortController();
  const completed = [];
  let dispatches = 0;
  let claimed = 0;
  const worker = new JobWorker({ services: {
    job: { dispatch: async () => { if (++dispatches === 2) controller.abort(); }, claim: async () => (++claimed === 1 ? { kind: 'WORK' } : null), complete: async (job, result) => completed.push(result), fail: async () => assert.fail('job should complete') },
    'job-handler': { WORK: async () => ({ outcome: 'DONE' }) },
  }, logger: { error: () => assert.fail('no dispatch error expected') } });
  await worker.run({ signal: controller.signal });
  assert.equal(dispatches, 2);
  assert.deepEqual(completed, [{ outcome: 'DONE' }]);
  const failed = new AbortController();
  const errors = [];
  const unavailable = new JobWorker({ services: {
    job: { dispatch: async () => { failed.abort(); throw new Error('database unavailable'); } }, 'job-handler': {},
  }, logger: { error: message => errors.push(message) } });
  await unavailable.run({ signal: failed.signal });
  assert.equal(errors.length, 1);
  const idle = new JobWorker({ services: { job: { dispatch: async () => {}, claim: async () => null }, 'job-handler': {} }, logger: { error: () => {} } });
  await assert.rejects(() => idle.run({ signal: { aborted: false } }), TypeError);
});

test('job handlers skip out-of-scope recipients and normalize file deletion failures', async () => {
  let user = { _id: 'recipient', role: 'CLUSTER_ADMIN', clusterId: 'cluster', status: 'ACTIVE' };
  const notification = { _id: 'notification', userId: 'recipient', schoolId: 'school', title: 'Title', message: 'Text' };
  let visible = false;
  let asset = { _id: 'asset', status: 'DELETING' };
  const handlers = new JobHandler({ repositories: { system: {
    findNotification: async () => notification, findUserById: async () => user, findRole: async () => ({ code: user.role }), schoolExists: async () => false, findFileAsset: async () => asset,
  } }, services: {
    role: { visibleRole: () => visible }, mail: { notifyUserByEmail: async () => assert.fail('ineligible recipient must not receive mail') },
    file: { purgeAsset: async value => { assert.equal(value, asset); throw new Error('storage outage'); } },
  } });
  assert.deepEqual(await handlers.NOTIFICATION_EMAIL({ resourceId: 'notification', schoolId: 'school' }), { skipped: true, outcome: 'RECIPIENT_INACTIVE' });
  visible = true;
  assert.deepEqual(await handlers.NOTIFICATION_EMAIL({ resourceId: 'notification', schoolId: 'school' }), { skipped: true, outcome: 'RECIPIENT_SCOPE_CHANGED' });
  user = { ...user, role: 'STUDENT', schoolId: 'foreign' };
  assert.equal((await handlers.NOTIFICATION_EMAIL({})).outcome, 'RECIPIENT_SCOPE_CHANGED');
  await assert.rejects(() => handlers.FILE_DELETE({}), error => error.code === 'FILE_DELETE_FAILED');
  asset = null;
  assert.deepEqual(await handlers.FILE_DELETE({}), { outcome: 'FILE_ALREADY_REMOVED' });
});

test('notification gateways send structured requests, handle errors/timeouts and retain delivery state', async t => {
  env(t, { SMS_GATEWAY_URL: 'https://gateway.example.invalid/sms', SMS_GATEWAY_TOKEN: 'fixture-token', ZALO_GATEWAY_URL: '', PUSH_GATEWAY_URL: 'https://gateway.example.invalid/push' });
  const sent = [];
  const notification = { _id: 'notice', title: 'Title', message: 'Body', delivery: { OLD: { status: 'SENT' } } };
  let saved;
  const service = new NotificationDelivery({ persistence: { notificationFindOne: async () => notification, userFindById: async () => ({ phone: '+84901234567' }), deliverSave: async row => { saved = row; } }, services: { 'data-scope': { objectId: value => value } } });
  t.mock.method(globalThis, 'fetch', async (url, options) => { sent.push({ url, options }); return { ok: true }; });
  assert.deepEqual(await service.deliverChannel('SMS', '+84901234567', 'Message'), { status: 'SENT' });
  assert.deepEqual(JSON.parse(sent[0].options.body), { channel: 'SMS', recipient: '+84901234567', message: 'Message' });
  assert.equal(sent[0].options.headers.Authorization, 'Bearer fixture-token');
  const result = await service.deliver({ _id: 'user' }, 'notice', ['sms', 'zalo', 'push']);
  assert.equal(result.results.SMS.status, 'SENT');
  assert.equal(result.results.ZALO.status, 'SKIPPED');
  assert.equal(saved.delivery.OLD.status, 'SENT');
  assert.ok(saved.delivery.SMS.at instanceof Date);
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 503 }));
  assert.deepEqual(await service.deliverChannel('SMS', 'recipient', 'Message'), { status: 'FAILED', reason: 'gateway_error' });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', async (_url, options) => new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })));
  const timedOut = service.deliverChannel('SMS', 'recipient', 'Message');
  t.mock.timers.tick(5000);
  assert.deepEqual(await timedOut, { status: 'FAILED', reason: 'timeout' });
});

test('mail filtering never sends a Gmail-only message to an unsupported recipient', async t => {
  env(t, { GMAIL_USER: 'sender@gmail.com', GMAIL_APP_PASSWORD: 'fixture-only', AUTH_GMAIL_ONLY: 'true' });
  const sends = [];
  let transports = 0;
  let closed = false;
  t.mock.method(nodemailer, 'createTransport', () => { transports += 1; return { sendMail: async mail => { sends.push(mail); return { messageId: 'fixture-message' }; }, close: () => { closed = true; } }; });
  const service = new MailService({});
  assert.deepEqual(await service.sendMail({ to: 'user@example.com', subject: 'No delivery' }), { skipped: true, reason: 'no_gmail_recipients' });
  assert.equal(sends.length, 0);
  assert.equal((await service.sendMail({ to: ['user@gmail.com', 'other@example.com'], subject: 'Safe subject' })).skipped, false);
  assert.equal(sends[0].to, 'user@gmail.com');
  assert.equal(transports, 1);
  service.closeTransporter();
  assert.equal(closed, true);
});

test('a worker fails an unknown job kind without executing or completing it', async () => {
  let failure;
  const worker = new JobWorker({ services: { job: {
    claim: async () => ({ kind: 'UNKNOWN' }),
    fail: async (job, error) => { assert.equal(job.kind, 'UNKNOWN'); failure = error; },
    complete: async () => assert.fail('unknown jobs cannot complete'),
  }, 'job-handler': {} }, logger: {} });
  assert.equal(await worker.runOnce(), true);
  assert.equal(failure.code, 'HANDLER_UNAVAILABLE');
});
