const { test } = require('node:test');
const assert = require('node:assert/strict');
const OnlinePayment = require('../../../services/common/payments/online-payment.service');
const f = require('../fixtures/business-fixture')();

test('persisted payment queries, duplicate recovery and callback fallback retain one receipt and the correct balance', async t => {
  const previous = process.env.PAYMENT_MOCK_SECRET;
  process.env.PAYMENT_MOCK_SECRET = 'coverage-functional-payment-key';
  t.after(() => { if (previous === undefined) delete process.env.PAYMENT_MOCK_SECRET; else process.env.PAYMENT_MOCK_SECRET = previous; });
  const invoice = await f.services.fee.createInvoice(f.admin, { title: 'Payment contracts', studentId: f.student._id, academicYearId: f.year._id, amount: 100, dueDate: '2099-01-01' });
  const input = { invoiceId: invoice._id, provider: 'MOCK', clientRequestId: 'contract-1' };
  const row = await f.services['online-payment'].createOnlinePayment(f.student, input);
  const rows = await f.services['online-payment'].listOnlinePayments(f.parent, { invoiceId: invoice._id, status: 'pending' });
  assert.deepEqual(rows.map(value => String(value._id)), [String(row._id)]);
  const populated = await f.services['online-payment'].getOnlinePayment(f.student, row._id);
  assert.equal(populated.invoiceId.title, 'Payment contracts');
  assert.equal(String(populated.studentId._id), String(f.student._id));

  const repository = f.repositories['online-payment'];
  const raced = Object.create(repository);
  raced.previousFindOne = raced.activeFindOne = async () => null;
  raced.createOnlinePaymentCreate = async () => { throw Object.assign(new Error('concurrent request'), { code: 11000 }); };
  const retry = new OnlinePayment({ persistence: raced, services: f.services });
  assert.equal(String((await retry.createOnlinePayment(f.student, input))._id), String(row._id));

  const sign = value => f.services['payment-gateway'].sign(value, process.env.PAYMENT_MOCK_SECRET);
  const payload = { orderId: row.providerOrderId, status: 'PAID', amount: 99 };
  await assert.rejects(() => f.services['online-payment'].webhook('MOCK', payload, sign(payload)), error => error.statusCode === 409);
  assert.equal((await f.models['fee-invoice'].findById(invoice._id)).paidAmount, 0);
  const fallback = Object.create(repository);
  fallback.runTransaction = async work => { await repository.runTransaction(work); return undefined; };
  const service = new OnlinePayment({ persistence: fallback, services: f.services });
  payload.amount = 100;
  assert.equal((await service.webhook('MOCK', payload, sign(payload))).status, 'PAID');
  assert.equal((await f.models['fee-invoice'].findById(invoice._id)).paidAmount, 100);
  assert.equal(await f.models.payment.countDocuments({ onlinePaymentId: row._id }), 1);
  assert.equal(await f.models['online-payment'].countDocuments(), 1);
});
