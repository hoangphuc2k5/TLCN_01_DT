const { test } = require('node:test');
const assert = require('node:assert/strict');
const AdminExtra = require('../../services/admin/admin-extra.service');
const RoleService = require('../../services/admin/role.service');
const TranscriptHistory = require('../../services/admin/transcript-history.service');
const Realtime = require('../../services/common/communication/message-realtime.service');
const ExportScope = require('../../services/common/files/export-scope.service');
const Accounting = require('../../services/finance/fee-invoice-accounting.service');
const Homework = require('../../services/common/academics/homework.service');
const Job = require('../../services/admin/job.service');
const Fee = require('../../services/finance/fee.service');
const Resource = require('../../services/common/platform/resource.service');
const RolePermissionCache = require('../../services/common/identity/role-permission-cache.service');

test('a failed loan restores the reserved copy and propagates the original failure', async () => {
  const failure = new Error('loan write failed');
  const actor = { _id: 'operator' };
  let available = 1;
  const service = new Resource({
    persistence: {
      reserveAvailableBook: async (id, school) => {
        assert.deepEqual([id, school], ['book', 'school']);
        available -= 1;
        return { available };
      },
      borrowBookCreate: async () => { throw failure; },
      returnBookFindByIdAndUpdate: async (id, update) => {
        assert.equal(id, 'book');
        available += update.$inc.available;
      },
    },
    services: {
      'data-scope': {},
      'write-scope': {
        scopedDocument: async () => ({ _id: 'book', schoolId: 'school' }),
        reference: async () => {},
      },
    },
  });
  await assert.rejects(service.borrowBook(actor, { bookId: 'book', borrowerId: 'borrower', dueAt: '2027-01-01' }), error => error === failure);
  assert.equal(available, 1);
});

test('a role update during a cache reload triggers a second read before either caller completes', async () => {
  let finishFirstRead;
  let reads = 0;
  const cache = new RolePermissionCache({
    persistence: {
      rolesFind: async () => {
        reads += 1;
        if (reads === 1) return new Promise(resolve => { finishFirstRead = resolve; });
        return [{ code: 'UPDATED', name: 'Updated role' }];
      },
    },
  });
  const initial = cache.reload();
  const afterUpdate = cache.reload();
  finishFirstRead([{ code: 'OLD', name: 'Old role' }]);
  for (const roles of await Promise.all([initial, afterUpdate])) {
    assert.deepEqual([...roles.keys()], ['UPDATED']);
  }
  assert.equal(reads, 2);
});

test('secondary ticket/template checks reject rows outside the actor scope even if a persistence adapter returns them', async () => {
  let school = { _id: 'foreign', clusterId: 'foreign-cluster' };
  const service = new AdminExtra({ persistence: {
    ticketFindOne: async () => ({ schoolId: 'foreign' }),
    templateFindById: async () => ({ isActive: true, scope: 'SYSTEM' }), schoolFindById: async () => school,
    updateTicketSave: async () => assert.fail('foreign ticket must not be saved'), applyTemplateToSchoolSave: async () => assert.fail('foreign school must not be saved'),
  }, services: {
    'data-scope': { schoolScope: async () => ({ schoolId: 'own' }), objectId: value => value },
    'write-scope': { targetSchool: async () => 'own' },
  } });
  await assert.rejects(() => service.updateTicket({ role: 'SCHOOL_ADMIN', schoolId: 'own' }, 'ticket', {}), error => error.statusCode === 403);
  await assert.rejects(() => service.applyTemplateToSchool({ role: 'SCHOOL_ADMIN', schoolId: 'own' }, 'own', 'template'), error => error.statusCode === 403);
  await assert.rejects(() => service.applyTemplateToSchool({ role: 'CLUSTER_ADMIN', clusterId: 'own-cluster' }, 'own', 'template'), error => error.statusCode === 403);
  school = null;
  await assert.rejects(() => service.applyTemplateToSchool({ role: 'SUPER_ADMIN' }, 'missing', 'template'), error => error.statusCode === 404);
});

test('role fallback remains tenant-filtered and missing update/delete permission cannot mutate owned roles', async () => {
  const owned = { _id: 'owned', code: 'OWN', level: 40, schoolId: 'own', isSystem: false };
  const foreign = { _id: 'foreign', code: 'FOREIGN', level: 40, schoolId: 'foreign' };
  const service = new RoleService({ persistence: {
    rolesFind: async () => [], roleFindById: async () => owned, roleFindById2: async () => owned,
    updateRoleSave: async () => assert.fail('permission denied'), deleteRoleFindByIdAndDelete: async () => assert.fail('permission denied'),
  }, services: {
    'data-scope': { objectId: value => value },
    'role-permission-cache': { ensureLoaded: async () => new Map([['OWN', owned], ['FOREIGN', foreign]]), getRoleLevel: async () => 20, normalizeRoleDoc: value => value, canAccess: async () => false },
  } });
  const actor = { role: 'SCHOOL_ADMIN', schoolId: 'own' };
  assert.deepEqual(await service.listRoles(actor), [owned]);
  assert.equal(service.canManageAccountRole({ role: 'ACADEMIC_AFFAIRS' }, { code: 'STUDENT' }), true);
  assert.equal(service.canManageAccountRole({ role: 'ACADEMIC_AFFAIRS' }, { code: 'SCHOOL_ADMIN' }), false);
  await assert.rejects(() => service.updateRole(actor, 'owned', {}), error => error.statusCode === 403);
  await assert.rejects(() => service.deleteRole(actor, 'owned'), error => error.statusCode === 403);
});

test('transcript version allocation stops after bounded duplicate-key retries', async () => {
  let attempts = 0;
  const service = new TranscriptHistory({ persistence: {
    existingFindOne: async () => null, latestFindOne: async () => ({ version: 4 }), duplicateFindOne: async () => null,
    captureCreate: async data => { attempts += 1; assert.equal(data.version, 5); throw Object.assign(new Error('concurrent version'), { code: 11000 }); },
  }, services: { certificate: { getTranscript: async () => ({ student: { _id: 'student', schoolId: 'school' }, grades: [], generatedAt: '2026-12-20' }) }, 'data-scope': {} } });
  await assert.rejects(() => service.capture({ _id: 'actor' }, 'student'), error => error.statusCode === 409);
  assert.equal(attempts, 5);
});

test('realtime ticket parsing rejects malformed tokens before any account lookup', async () => {
  const service = new Realtime({ persistence: { userFindById2: async () => assert.fail('invalid ticket must not trigger account lookup') }, services: { role: {}, 'role-permission-cache': {}, 'data-scope': {} } });
  await assert.rejects(() => service.authenticateTicket('not-a-token'), error => error.statusCode === 401);
});

test('report semester filters accept only grade semesters and invoice quantities reject invalid values', async () => {
  const service = new ExportScope({ services: {
    'role-permission-cache': { canAccess: async () => true },
    'data-scope': { schoolScope: async () => ({ schoolId: 'school' }), personalStudentIds: async () => null, objectId: value => value },
  } });
  const actor = { role: 'SCHOOL_ADMIN' };
  assert.deepEqual((await service.buildExportScope(actor, 'grades', { semester: '2' })).filter, { $and: [{ schoolId: 'school' }, { semester: 2 }] });
  await assert.rejects(() => service.buildExportScope(actor, 'grades', { semester: '3' }), error => error.statusCode === 400);
  await assert.rejects(() => service.buildExportScope(actor, 'fees', { semester: '1' }), error => error.statusCode === 400);
  const accounting = new Accounting({});
  assert.throws(() => accounting.normalizeLineItems([{ name: 'Invalid', quantity: -1, unitAmount: 10 }]), error => error.statusCode === 400);
});

test('homework ownership is checked again before writes even if the adapter returns another teacher assignment', async () => {
  const service = new Homework({ persistence: { rowFindOne: async () => ({ _id: 'homework', teacherId: 'other-teacher' }) }, services: {
    'data-scope': { schoolScope: async () => ({ schoolId: 'school' }), personalStudentIds: async () => null, objectId: value => value },
    'write-scope': {},
  } });
  await assert.rejects(() => service.updateHomework({ role: 'SUBJECT_TEACHER', _id: 'teacher' }, 'homework', { title: 'Unauthorized' }), error => error.statusCode === 403);
});

test('enqueue preserves storage failures other than duplicate-key races', async () => {
  const outage = new Error('storage unavailable');
  const service = new Job({ persistence: { enqueueFindOneAndUpdate: async () => { throw outage; } }, services: { 'data-scope': { objectId: value => value } } });
  await assert.rejects(() => service.enqueue({ kind: 'NOTIFICATION_EMAIL', resourceId: 'notification' }), error => error === outage);
});

test('invoice creation rejects missing required fields before any account lookup or persistence', async () => {
  const service = new Fee({ persistence: { invoiceCreate: async () => assert.fail('invalid invoices must not be persisted') }, services: {
    'data-scope': {}, 'write-scope': {}, 'export-scope': {}, 'fee-invoice-accounting': new Accounting({}),
  } });
  await assert.rejects(() => service.createInvoice({}, {}), error => error.statusCode === 400);
  await assert.rejects(() => service.createInvoice({}, { studentId: 'student', academicYearId: 'year', title: 'Zero', amount: 0, dueDate: '2099-01-01' }), error => error.statusCode === 400);
});
