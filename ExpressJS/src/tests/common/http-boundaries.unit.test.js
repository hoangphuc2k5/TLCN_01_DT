const { test } = require('node:test');
const assert = require('node:assert/strict');
const { body } = require('express-validator');
const validate = require('../../middleware/common/http/validate.middleware');
const upload = require('../../middleware/common/files/upload.middleware');
const { validateFile } = require('../../middleware/common/files/file-upload.middleware');
const { errorHandler, notFoundHandler } = require('../../middleware/common/http/error-handler.middleware');
const { success, failure } = require('../../utils/common/http/response.util');
const { assertGmailOnly, isGmailAddress } = require('../../utils/common/communication/gmail.util');
const { authorizeRoles, authorizePermission } = require('../../middleware/common/security/rbac.middleware');
const cache = require('../../config/container').services['role-permission-cache'];

const response = () => ({ status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } });
const middlewareResult = (middleware, user) => new Promise(resolve => middleware({ user }, {}, resolve));

test('validator returns all express-validator field failures and permits valid requests', async () => {
  const invalid = { body: { email: 'not-email', age: -1 } };
  await body('email').isEmail().withMessage('Email invalid').run(invalid);
  await body('age').isInt({ min: 0 }).withMessage('Age invalid').run(invalid);
  const error = await new Promise(resolve => validate(invalid, {}, resolve));
  assert.equal(error.statusCode, 422);
  assert.match(error.message, /Email invalid; Age invalid/);
  const valid = { body: { email: 'user@test.invalid' } };
  await body('email').isEmail().run(valid);
  assert.equal(await new Promise(resolve => validate(valid, {}, resolve)), undefined);
});

test('legacy Excel upload accepts the supported MIME types/extensions and rejects other files', async () => {
  for (const file of [
    { mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    { mimetype: 'application/vnd.ms-excel' }, { mimetype: 'application/octet-stream', originalname: 'DATA.XLSX' },
  ]) {
    const result = await new Promise(resolve => upload.fileFilter({}, file, (error, accepted) => resolve({ error, accepted })));
    assert.equal(result.error, null);
    assert.equal(result.accepted, true);
  }
  const error = await new Promise(resolve => upload.fileFilter({}, { mimetype: 'text/plain', originalname: 'notes.txt' }, resolve));
  assert.equal(error.statusCode, 400);
  const unnamed = await new Promise(resolve => upload.fileFilter({}, { mimetype: 'text/plain' }, resolve));
  assert.equal(unnamed.statusCode, 400);
});

test('text uploads reject invalid UTF-8 and NUL while preserving valid Unicode and Latin-1 filenames', () => {
  const file = { originalname: 'notes.txt', mimetype: 'text/plain', buffer: Buffer.from('Valid UTF-8 text') };
  for (const buffer of [Buffer.from([0xc3, 0x28]), Buffer.from([65, 0, 66])]) {
    assert.throws(() => validateFile({ ...file, buffer }), error => error.statusCode === 415);
  }
  assert.equal(validateFile({ ...file, originalname: Buffer.from('tài liệu.txt', 'utf8').toString('latin1') }).originalName, 'tài liệu.txt');
  assert.equal(validateFile({ ...file, originalname: 'café.txt' }).originalName, 'café.txt');
});

test('error boundary translates validation and duplicate errors, hides server detail and forwards sent headers', t => {
  const previous = process.env.NODE_ENV;
  t.after(() => { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; });
  process.env.NODE_ENV = 'test';
  for (const [error, code, message] of [
    [{ name: 'ValidationError', errors: { a: { message: 'required' }, b: { message: 'invalid' } } }, 422, 'required; invalid'],
    [{ code: 11000, keyPattern: { email: 1 } }, 409, 'Giá trị email đã tồn tại'],
    [{ code: 11000 }, 409, 'Giá trị field đã tồn tại'],
    [{}, 500, 'Internal Server Error'],
  ]) {
    const res = response();
    errorHandler(error, {}, res, () => assert.fail('headers were not sent'));
    assert.equal(res.code, code);
    assert.equal(res.data.EM, message);
    assert.equal(res.data.data, null);
  }
  process.env.NODE_ENV = 'production';
  const res = response();
  errorHandler({ message: 'private DB connection info', errorCode: 99 }, {}, res, () => {});
  assert.deepEqual(res.data, { EC: 1, EM: 'Internal Server Error', data: null });
  const original = new Error('sent');
  let forwarded;
  errorHandler(original, {}, { headersSent: true }, error => { forwarded = error; });
  assert.equal(forwarded, original);
  let missing;
  notFoundHandler({ originalUrl: '/missing' }, {}, error => { missing = error; });
  assert.equal(missing.statusCode, 404);
  assert.match(missing.message, /\/missing/);
});

test('response helpers preserve explicit failures, data and default contracts', () => {
  const res = response();
  assert.equal(success(res), res);
  assert.deepEqual(res.data, { EC: 0, EM: 'Success', data: null });
  success(res, { id: 1 }, 'Created', 201);
  assert.equal(res.code, 201);
  assert.deepEqual(res.data, { EC: 0, EM: 'Created', data: { id: 1 } });
  failure(res);
  assert.equal(res.code, 400);
  assert.deepEqual(res.data, { EC: 1, EM: 'Error', data: null });
  failure(res, 'Rejected', 42, 409, { field: 'email' });
  assert.equal(res.code, 409);
  assert.deepEqual(res.data, { EC: 42, EM: 'Rejected', data: { field: 'email' } });
});

test('Gmail policy recognizes normalization and respects the configured opt-out', t => {
  const previous = process.env.AUTH_GMAIL_ONLY;
  t.after(() => { if (previous === undefined) delete process.env.AUTH_GMAIL_ONLY; else process.env.AUTH_GMAIL_ONLY = previous; });
  delete process.env.AUTH_GMAIL_ONLY;
  assert.equal(isGmailAddress(), false);
  assert.equal(isGmailAddress(' USER@GoogleMail.com '), true);
  assert.equal(assertGmailOnly('user@gmail.com'), true);
  assert.throws(() => assertGmailOnly('user@example.com'), error => error.statusCode === 403 && error.errorCode === 403);
  process.env.AUTH_GMAIL_ONLY = 'false';
  assert.equal(assertGmailOnly('user@example.com'), true);
});

test('role and legacy permission guards enforce authentication, OR semantics and error propagation', async t => {
  assert.equal((await middlewareResult(authorizeRoles('SCHOOL_ADMIN'))).statusCode, 401);
  assert.equal((await middlewareResult(authorizeRoles('SCHOOL_ADMIN'), { role: 'STUDENT' })).statusCode, 403);
  assert.equal(await middlewareResult(authorizeRoles('SCHOOL_ADMIN'), { role: 'SCHOOL_ADMIN' }), undefined);
  assert.equal((await middlewareResult(authorizePermission('MANAGE_USERS'))).statusCode, 401);
  const seen = [];
  t.mock.method(cache, 'hasPermissionLegacy', async (role, permission) => { seen.push([role, permission]); return permission === 'VIEW_REPORTS'; });
  assert.equal(await middlewareResult(authorizePermission('MANAGE_USERS', 'VIEW_REPORTS'), { role: 'READER' }), undefined);
  assert.deepEqual(seen, [['READER', 'MANAGE_USERS'], ['READER', 'VIEW_REPORTS']]);
  assert.equal((await middlewareResult(authorizePermission('MANAGE_USERS'), { role: 'READER' })).statusCode, 403);
  const outage = new Error('cache unavailable');
  t.mock.method(cache, 'hasPermissionLegacy', async () => { throw outage; });
  assert.equal(await middlewareResult(authorizePermission('VIEW_REPORTS'), { role: 'READER' }), outage);
});
