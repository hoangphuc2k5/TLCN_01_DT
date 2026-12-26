const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const bcrypt = require('bcrypt');
const f = require('../common/fixtures/business-fixture')();
const id = () => new Types.ObjectId();
const rejects = (operation, status) => assert.rejects(operation, error => error.statusCode === status);
const password = 'A1!CoverageTemporary';
const input = extra => ({ name: 'New account', email: 'new@coverage.invalid', role: 'STUDENT', password, schoolId: f.school._id, ...extra });
beforeEach(() => { process.env.ALLOW_PASSWORD_LOGIN = 'true'; });

test('creating accounts validates required fields, roles, school references and parent relationships', async () => {
  const s = f.services.user;
  await rejects(() => s.createUser(f.admin, {}), 400);
  await rejects(() => s.createUser(f.admin, input({ password: undefined })), 400);
  await rejects(() => s.createUser(f.admin, input({ role: 'NO_SUCH_ROLE' })), 400);
  await rejects(() => s.createUser(f.admin, input({ parentOf: 'not-an-array' })), 400);
  await rejects(() => s.createUser(f.admin, input({ parentOf: [f.student._id] })), 400);
  await rejects(() => s.createUser(f.admin, input({ role: 'PARENT', parentOf: [f.foreignStudent._id] })), 403);
  await rejects(() => s.createUser(f.superAdmin, input({ role: 'CLUSTER_ADMIN', clusterId: id() })), 400);
  await rejects(() => s.createUser(f.clusterAdmin, input({ role: 'SCHOOL_ADMIN', schoolId: f.foreignSchool._id })), 403);
  const parent = await s.createUser(f.admin, input({ role: 'PARENT', parentOf: [f.student._id] }));
  assert.equal(String(parent.parentOf[0]), String(f.student._id));
  assert.equal(parent.password, undefined);
  assert.ok(await bcrypt.compare(password, (await f.models.user.findById(parent._id).select('+password')).password));
});

test('super-admin creation resolves global and cluster accounts without accepting a school link', async () => {
  const s = f.services.user;
  const global = await s.createUser(f.superAdmin, input({ role: 'SUPER_ADMIN', clusterId: f.cluster._id }));
  assert.equal(global.schoolId, null);
  assert.equal(global.clusterId, null);
  const cluster = await s.createUser(f.superAdmin, input({ email: 'cluster-new@coverage.invalid', role: 'CLUSTER_ADMIN', clusterId: f.cluster._id }));
  assert.equal(cluster.schoolId, null);
  assert.equal(String(cluster.clusterId), String(f.cluster._id));
  await rejects(() => s.createUser(f.superAdmin, input({ email: 'missing-cluster@coverage.invalid', role: 'CLUSTER_ADMIN' })), 400);
});

test('password-login policy permits passwordless Gmail accounts and rejects non-Gmail creation when disabled', async () => {
  process.env.ALLOW_PASSWORD_LOGIN = 'false';
  const s = f.services.user;
  await rejects(() => s.createUser(f.admin, input({ email: 'new@example.com', password: undefined })), 400);
  const account = await s.createUser(f.admin, input({ email: ' Google.New@Gmail.com ', password: undefined }));
  assert.equal(account.email, 'google.new@gmail.com');
  const stored = await f.models.user.findById(account._id).select('+password');
  assert.equal(stored.password, null);
  assert.equal(stored.authProvider, 'google');
});

test('user listing intersects tenant, role, keyword and directory scopes', async () => {
  const s = f.services.user;
  const admins = await s.listUsers(f.superAdmin, { schoolId: f.school._id, role: 'SCHOOL_ADMIN', q: 'admin', limit: 5 });
  assert.deepEqual(admins.map(row => String(row._id)), [String(f.admin._id)]);
  assert.equal((await s.listUsers(f.admin, { role: 'SUPER_ADMIN' })).length, 0);
  assert.ok((await s.listUsers(f.clusterAdmin, { scope: 'directory' })).every(row => String(row.clusterId || f.cluster._id) === String(f.cluster._id)));
  const directory = await s.listUsers(f.admin, { scope: 'directory', q: 'student', limit: 1 });
  assert.equal(directory.length, 1);
  assert.equal(directory[0].password, undefined);
  assert.equal(directory[0].security, undefined);
  const school = await s.listUsers(f.admin);
  assert.ok(school.every(row => String(row.schoolId?._id || row.schoolId) === String(f.school._id)));
  const first = await s.listUsers(f.admin, { limit: 1, status: 'ACTIVE' });
  const second = await s.listUsers(f.admin, { limit: 1, status: 'ACTIVE', offset: 1 });
  assert.equal(first.length, 1);
  assert.equal(second.length, 1);
  assert.notEqual(String(first[0]._id), String(second[0]._id));
  assert.equal((await s.listUsers(f.admin, { q: second[0].email, limit: 1 }))[0].email, second[0].email);
  assert.deepEqual(await s.listUsers(f.admin, { q: f.foreignStudent.email }), []);
  await rejects(() => s.listUsers(f.admin, { status: 'unknown' }), 400);
  await rejects(() => s.listUsers(f.admin, { offset: -1 }), 400);
});

test('updates normalize identity fields, reject cross-scope edits and preserve student transfer rules', async () => {
  const s = f.services.user;
  const updated = await s.updateUser(f.admin, f.otherTeacher._id, { name: 'Revised', email: ' REVISED@Coverage.invalid ', role: 'homeroom_teacher', phone: '123', bio: 'Profile', password: 'must not change password' });
  assert.equal(updated.email, 'revised@coverage.invalid');
  assert.equal(updated.role, 'HOMEROOM_TEACHER');
  assert.equal(updated.name, 'Revised');
  assert.equal(updated.password, undefined);
  await rejects(() => s.updateUser(f.admin, id(), {}), 404);
  await rejects(() => s.updateUser(f.admin, f.foreignStudent._id, { name: 'Foreign edit' }), 403);
  await rejects(() => s.updateUser(f.clusterAdmin, f.foreignStudent._id, { name: 'Foreign edit' }), 403);
  await rejects(() => s.updateUser(f.superAdmin, f.student._id, { schoolId: f.foreignSchool._id, classId: f.foreignClass._id }), 400);
  await rejects(() => s.updateUser(f.admin, f.student._id, { role: 'PARENT', classId: null }), 400);
  assert.equal((await f.models.user.findById(f.student._id)).role, 'STUDENT');
});

test('reset and deletion require a managed existing account and reset forces password change', async () => {
  const s = f.services.user;
  await rejects(() => s.resetPassword(f.admin, id()), 404);
  await rejects(() => s.deleteUser(f.admin, id()), 404);
  await rejects(() => s.deleteUser(f.admin, f.admin._id), 400);
  await rejects(() => s.deleteUser(f.admin, f.foreignStudent._id), 403);
  const reset = await s.resetPassword(f.admin, f.student._id);
  assert.equal(reset.user.password, undefined);
  const stored = await f.models.user.findById(f.student._id).select('+password +security');
  assert.equal(stored.security.mustChangePassword, true);
  assert.ok(await bcrypt.compare(reset.defaultPassword, stored.password));
  assert.equal(await s.deleteUser(f.admin, f.peer._id), true);
  assert.equal(await f.models.user.findById(f.peer._id), null);
});
