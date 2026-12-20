const { test } = require('node:test');
const assert = require('node:assert/strict');
const Gateway = require('../../../services/common/payments/payment-gateway.service');
const SecretCrypto = require('../../../services/common/payments/payment-secret-crypto.service');
const Settings = require('../../../services/common/payments/school-payment-settings.service');
const OnlinePayment = require('../../../services/common/payments/online-payment.service');
const Fee = require('../../../services/finance/fee.service');
const { refreshInvoiceStatus } = require('../../../utils/common/payments/online-invoice-status.util');
const rejects = (operation, status) => assert.rejects(operation, error => error.statusCode === status);

function env(t, changes) {
  const previous = Object.fromEntries(Object.keys(changes).map(key => [key, process.env[key]]));
  Object.assign(process.env, changes);
  t.after(() => { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
}

test('configured gateway adapters construct checkout payloads and normalize their response contracts', async t => {
  env(t, { NODE_ENV: 'test', MOMO_CHECKOUT_URL: 'https://gateway.example.invalid/checkout', MOMO_SECRET_KEY: 'fixture-gateway-key', FRONTEND_URL: 'https://frontend.example.invalid' });
  const service = new Gateway({ services: { 'vnpay-gateway': {} } });
  const momo = service.getGateway('momo');
  const result = await momo.createPayment({ orderId: 'order-1', amount: 123, returnUrl: 'https://frontend.example.invalid/return' });
  const url = new URL(result.checkoutUrl);
  assert.equal(url.origin, 'https://gateway.example.invalid');
  assert.equal(url.searchParams.get('orderId'), 'order-1');
  assert.equal(url.searchParams.get('amount'), '123');
  assert.equal(url.searchParams.get('returnUrl'), 'https://frontend.example.invalid/return');
  assert.equal(momo.verifyWebhook(result.payload, url.searchParams.get('signature')), true);
  assert.deepEqual(momo.normalizeWebhook({ order_id: 'order-2', resultCode: 0, transId: 'transaction-2' }), { orderId: 'order-2', status: 'PAID', transactionId: 'transaction-2' });
  assert.equal(momo.normalizeWebhook({ orderId: 'order-3', status: 'PAID' }).status, 'PAID');
  assert.equal(momo.normalizeWebhook({ orderId: 'order-3', status: 'FAILED' }).status, 'FAILED');
  assert.equal((await momo.createPayment({ orderId: 'order-4', amount: 1 })).payload.returnUrl, 'https://frontend.example.invalid');
});

test('payment secret configuration fails closed for missing keys and invalid stored ciphertext', t => {
  env(t, { PAYMENT_CONFIG_ENCRYPTION_KEY: 'a1'.repeat(32) });
  const service = new SecretCrypto({});
  const stored = service.encrypt('fixture-merchant-secret', 'school-1');
  assert.equal(service.decrypt(stored, 'school-1'), 'fixture-merchant-secret');
  assert.throws(() => service.decrypt(stored, 'school-2'), error => error.statusCode === 503);
  process.env.PAYMENT_CONFIG_ENCRYPTION_KEY = 'invalid-key';
  assert.throws(() => service.encrypt('secret', 'school-1'), error => error.statusCode === 503);
  assert.throws(() => service.decrypt(stored, 'school-1'), error => error.statusCode === 503);
});

test('school merchant settings validate ownership/input and always release failed transaction sessions', async t => {
  env(t, { PAYMENT_CONFIG_ENCRYPTION_KEY: 'a2'.repeat(32) });
  let current = null;
  let transactionError = null;
  let ended = 0;
  const crypto = new SecretCrypto({});
  const service = new Settings({ persistence: {
    findCurrentForSchool: async () => current,
    findCurrentForSchoolWithSecret: async () => current,
    findByIdWithSecret: async () => current,
    startSession: async () => ({ withTransaction: async callback => { if (transactionError) throw transactionError; await callback(); }, endSession: async () => { ended += 1; } }),
    deactivateCurrent: async () => {},
    createVersion: async data => { current = { ...data, _id: 'version' }; return current; },
    disableCurrent: async () => current,
  }, services: { 'payment-secret-crypto': crypto } });
  const actor = { _id: 'admin', role: 'SCHOOL_ADMIN', schoolId: 'school-1' };
  await rejects(() => service.getVnpaySettings({ role: 'STUDENT' }), 403);
  assert.equal((await service.getVnpaySettings(actor)).configured, false);
  assert.equal(await service.getForTransaction(null), null);
  assert.equal(await service.getForTransaction('missing'), null);
  await rejects(() => service.saveVnpaySettings(actor), 400);
  await rejects(() => service.saveVnpaySettings(actor, { merchantCode: 'BAD VALUE' }), 400);
  await rejects(() => service.saveVnpaySettings(actor, { merchantCode: 'VALID', hashSecret: 'short' }), 400);
  await rejects(() => service.saveVnpaySettings(actor, { merchantCode: 'VALID' }), 400);
  const saved = await service.saveVnpaySettings(actor, { merchantCode: 'VALID', hashSecret: 'fixture-secret' });
  assert.equal(saved.secretConfigured, true);
  assert.equal(saved.encryptedSecret, undefined);
  assert.equal(saved.hashSecret, undefined);
  assert.equal((await service.getForTransaction('version')).hashSecret, 'fixture-secret');
  assert.equal((await service.getVnpaySettings(actor)).merchantCode, 'VALID');
  await service.saveVnpaySettings(actor, { merchantCode: 'REVISED' });
  assert.equal((await service.getForTransaction('version')).hashSecret, 'fixture-secret');
  transactionError = Object.assign(new Error('duplicate merchant'), { code: 11000 });
  await rejects(() => service.saveVnpaySettings(actor, { merchantCode: 'DUPLICATE' }), 409);
  transactionError = new Error('database unavailable');
  await assert.rejects(() => service.saveVnpaySettings(actor, { merchantCode: 'OUTAGE' }), error => error === transactionError);
  assert.equal(ended, 4);
});

function online(overrides = {}) {
  const invoice = { _id: 'invoice', schoolId: 'school', studentId: 'student', amount: 100, paidAmount: 0, dueDate: '2099-01-01' };
  const row = { _id: 'payment', invoiceId: 'invoice', schoolId: 'school', studentId: 'student', amount: 10, provider: 'MOCK', status: 'PENDING' };
  const calls = [];
  const persistence = {
    invoiceFindOne: async () => invoice, previousFindOne: async () => null, activeFindOne: async () => null, newObjectId: () => 'order',
    createOnlinePaymentCreate: async value => { calls.push(['create', value]); throw Object.assign(new Error('duplicate request'), { code: 11000 }); },
    createOnlinePaymentFindOne: async filter => { calls.push(['recover', filter]); return row; },
    listOnlinePaymentsFind: async filter => { calls.push(['list', filter]); return [row]; },
    rowFindOne: async filter => { calls.push(['get', filter]); return row; },
    rowFindOne2: async () => row, runTransaction: async work => work('session'),
    paidFindOneAndUpdate: async () => ({ ...row, status: 'PAID' }),
    invoiceFindOne2: async () => invoice, webhookSave: async value => { calls.push(['invoice', { ...value }]); },
    webhookCreate: async data => { calls.push(['receipt', data]); },
    webhookFindById: async () => ({ ...row, status: 'PAID' }),
    ...overrides,
  };
  const gateway = { createPayment: async () => ({ checkoutUrl: 'https://gateway.example.invalid/checkout', payload: {} }), verifyWebhook: () => true, normalizeWebhook: payload => ({ orderId: payload.orderId, status: payload.status }) };
  const service = new OnlinePayment({ persistence, services: {
    'data-scope': { objectId: value => value, schoolScope: async () => ({ schoolId: 'school' }), personalStudentIds: async () => ['student'] },
    'payment-gateway': { getGateway: () => gateway }, 'school-payment-settings': {},
    'fee-invoice-accounting': { allocatePayment: (value, amount) => { value.paidAmount += amount; }, recalculateLineItems: () => {} },
  } });
  return { service, calls, invoice, row };
}

test('online payment creation recovers duplicate client requests and list/get retain personal scope', async () => {
  const { service, calls, row } = online();
  assert.equal(await service.createOnlinePayment({}, { invoiceId: 'invoice', provider: 'MOCK', clientRequestId: 'client-1' }), row);
  assert.deepEqual(calls[1], ['recover', { requestKey: 'school:student:client-1' }]);
  await service.listOnlinePayments({}, { invoiceId: 'invoice', status: 'pending' });
  assert.deepEqual(calls.at(-1), ['list', { schoolId: 'school', studentId: { $in: ['student'] }, invoiceId: 'invoice', status: 'PENDING' }]);
  assert.equal(await service.getOnlinePayment({}, 'payment'), row);
  assert.deepEqual(calls.at(-1), ['get', { _id: 'payment', schoolId: 'school', studentId: { $in: ['student'] } }]);
  await rejects(() => online({ rowFindOne: async () => null }).service.getOnlinePayment({}, 'missing'), 404);
});

test('online payment callbacks preserve partial balances and do not record a receipt after losing a confirmation race', async () => {
  const { service, calls, invoice } = online();
  await service.webhook('MOCK', { orderId: 'order', status: 'PAID', amount: 10 }, 'fixture-signature');
  assert.equal(invoice.paidAmount, 10);
  assert.equal(invoice.status, 'PARTIAL');
  assert.equal(calls.find(call => call[0] === 'receipt')[1][0].amount, 10);
  const raced = online({ paidFindOneAndUpdate: async () => null });
  assert.equal((await raced.service.webhook('MOCK', { orderId: 'order', status: 'PAID', amount: 10 }, 'fixture-signature')).status, 'PAID');
  assert.ok(!raced.calls.some(call => call[0] === 'receipt' || call[0] === 'invoice'));
});

test('manual payment transaction availability errors remain HTTP 503 and other storage errors are preserved', async () => {
  let thrown = Object.assign(new Error('standalone'), { code: 20 });
  const service = new Fee({ persistence: { invoiceFindById: async () => ({ _id: 'invoice', schoolId: 'school' }), recordPaymentTransaction: async () => { throw thrown; } }, services: {
    'export-scope': {}, 'write-scope': {}, 'data-scope': {}, 'fee-invoice-accounting': {},
  } });
  await rejects(() => service.recordPayment({ role: 'SCHOOL_ADMIN', schoolId: 'school' }, { invoiceId: 'invoice', amount: 10, method: 'CASH' }), 503);
  thrown = new Error('storage outage');
  await assert.rejects(() => service.recordPayment({ role: 'SCHOOL_ADMIN', schoolId: 'school' }, { invoiceId: 'invoice', amount: 10, method: 'CASH' }), error => error === thrown);
});

test('online payment creation preserves non-duplicate storage failures without recovering another request', async () => {
  const outage = new Error('storage unavailable');
  const { service, calls } = online({ createOnlinePaymentCreate: async () => { throw outage; } });
  await assert.rejects(() => service.createOnlinePayment({}, { invoiceId: 'invoice', provider: 'MOCK', clientRequestId: 'client-2' }), error => error === outage);
  assert.ok(!calls.some(call => call[0] === 'recover'));
});

test('invoice status follows unpaid due dates, partial balances and completed payment', () => {
  for (const [paidAmount, dueDate, expected] of [
    [0, '2099-01-01', 'UNPAID'], [0, '2000-01-01', 'OVERDUE'], [25, '2000-01-01', 'PARTIAL'], [100, '2099-01-01', 'PAID'],
  ]) {
    const invoice = { amount: 100, paidAmount, dueDate };
    assert.equal(refreshInvoiceStatus(invoice), invoice);
    assert.equal(invoice.status, expected);
  }
});
