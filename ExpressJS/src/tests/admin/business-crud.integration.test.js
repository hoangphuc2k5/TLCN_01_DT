const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const businessFixture = require('../common/fixtures/business-fixture');
const f = businessFixture();
const id = () => new Types.ObjectId();
const ids = rows => rows.map(row => String(row._id));
const rejects = (operation, status) => assert.rejects(operation, error => error.statusCode === status);

test('stale managed-user writes cannot overwrite or delete a transferred student', async () => {
  const app = f.services['school-transfer'];
  const destination = await f.user('receivingprincipal', 'SCHOOL_ADMIN', {
    schoolId: f.foreignSchool._id, clusterId: f.otherCluster._id,
  });
  const request = await app.create(f.admin, {
    studentId: f.student._id, toSchoolId: f.foreignSchool._id, toEducationLevel: 'HIGH',
    requestedDate: '2026-11-01', reason: 'Family move',
  });
  const { _id, schoolId, clusterId, role } = f.student;
  const checkedScope = { _id, schoolId, clusterId, role };
  await app.decide(destination, request._id, { action: 'accept' });
  assert.equal(await f.repositories.user.updateManagedUser(checkedScope, { name: 'Stale edit', schoolId }), null);
  assert.equal(await f.repositories.user.deleteManagedUser(checkedScope), null);
  await rejects(() => f.services.user.updateUser(f.admin, _id, { name: 'Stale edit' }), 403);
  const student = await f.models.user.findById(f.student._id);
  assert.equal(String(student.schoolId), String(f.foreignSchool._id));
  assert.equal(student.name, f.student.name);
});

test('cluster CRUD validates identity, preserves immutable code and refuses deletion with members', async () => {
  const s = f.services.tenant;
  await rejects(() => s.createCluster({ name: 'Missing code' }), 400);
  const row = await s.createCluster({ name: 'New cluster', code: 'NEW' });
  assert.equal((await s.updateCluster(row._id, { name: 'Renamed', description: 'A cluster', status: 'INACTIVE', code: 'FORGED' })).code, 'NEW');
  assert.deepEqual(ids(await s.listClusters(f.clusterAdmin, { q: 'coverage' })), [String(f.cluster._id)]);
  assert.equal((await s.listClusters(f.superAdmin)).length, 3);
  await rejects(() => s.updateCluster(id(), { name: 'Missing' }), 404);
  await rejects(() => s.deleteCluster(f.cluster._id), 400);
  assert.equal(await s.deleteCluster(row._id), true);
  assert.equal(await f.models.cluster.findById(row._id), null);
});

test('school CRUD enforces cluster ownership and field allowlists', async () => {
  const s = f.services.tenant;
  await rejects(() => s.createSchool(f.superAdmin, { name: 'Missing' }), 400);
  await rejects(() => s.createSchool(f.superAdmin, { name: 'Bad cluster', code: 'BAD', subdomain: 'bad', clusterId: id() }), 400);
  const created = await s.createSchool(f.clusterAdmin, { name: 'Member', code: 'MEMBER', subdomain: 'member', clusterId: f.otherCluster._id, secret: 'discard' });
  assert.equal(String(created.clusterId), String(f.cluster._id));
  const global = await s.updateSchool(f.superAdmin, created._id, { name: 'Global edit', code: 'MEMBER2', subdomain: 'member2', address: 'Address', phone: '123', email: 'office@test.invalid', logo: 'logo', schoolType: 'HIGH', status: 'INACTIVE', clusterId: f.cluster._id });
  assert.equal(global.code, 'MEMBER2');
  const updated = await s.updateSchool(f.admin, f.school._id, { name: 'Local edit', address: 'Local address', phone: '456', email: 'local@test.invalid', logo: 'local', schoolType: 'HIGH', code: 'HACK', clusterId: f.otherCluster._id });
  assert.equal(updated.code, 'COVA');
  assert.equal(String(updated.clusterId._id), String(f.cluster._id));
  assert.equal(updated.name, 'Local edit');
  await rejects(() => s.updateSchool(f.superAdmin, id(), {}), 404);
  await rejects(() => s.updateSchool(f.clusterAdmin, f.foreignSchool._id, { name: 'Foreign' }), 403);
  await rejects(() => s.updateSchool(f.admin, f.foreignSchool._id, { name: 'Foreign' }), 403);
  assert.deepEqual(ids(await s.listSchools(f.superAdmin, { clusterId: f.cluster._id, status: 'INACTIVE', q: 'Global' })), [String(created._id)]);
  assert.equal((await s.listSchools(f.clusterAdmin)).length, 2);
  assert.deepEqual(ids(await s.listSchools(f.admin)), [String(f.school._id)]);
  assert.equal(await s.deleteSchool(created._id), true);
  assert.equal(await f.models.school.findById(created._id), null);
});

test('academic year validation occurs before replacing the current year', async () => {
  const s = f.services.academic;
  await assert.rejects(() => s.createAcademicYear(f.admin, { name: 'Invalid', isCurrent: true }));
  assert.equal((await f.models['academic-year'].findById(f.year._id)).isCurrent, true);
  const year = await s.createAcademicYear(f.admin, { name: '2027-2028', startDate: '2027-08-01', endDate: '2028-07-01', isCurrent: true });
  assert.equal((await f.models['academic-year'].findById(f.year._id)).isCurrent, false);
  assert.equal(year.isCurrent, true);
  assert.equal((await s.listAcademicYears(f.superAdmin, { schoolId: f.school._id })).length, 2);
  assert.equal((await s.listAcademicYears(f.admin)).length, 2);
});

test('class and subject CRUD keeps references and tenant fields under server control', async () => {
  const s = f.services.academic;
  await rejects(() => s.createClass(f.admin, {}), 400);
  const cls = await s.createClass(f.admin, { name: '11A', gradeLevel: 11, academicYearId: f.year._id, homeroomTeacherId: f.teacher._id });
  const updated = await s.updateClass(f.admin, cls._id, { name: '11B', room: 'R2', schoolId: f.foreignSchool._id });
  assert.equal(updated.name, '11B');
  assert.equal(String(updated.schoolId), String(f.school._id));
  assert.equal(await s.deleteClass(f.admin, cls._id), true);
  assert.equal(await f.models.class.findById(cls._id), null);
  await rejects(() => s.updateClass(f.admin, id(), { name: 'Missing' }), 404);
  await rejects(() => s.deleteClass(f.admin, f.foreignClass._id), 404);
  await rejects(() => s.createSubject(f.admin, { name: 'Missing code' }), 400);
  const subject = await s.createSubject(f.admin, { name: 'Physics', code: 'PHY', gradeLevels: [10] });
  const listedSubjects = await s.listSubjects(f.admin);
  assert.equal(listedSubjects.find(row => String(row._id) === String(f.subject._id)).isInUse, true);
  assert.equal(listedSubjects.find(row => String(row._id) === String(subject._id)).isInUse, false);
  assert.equal((await s.updateSubject(f.admin, subject._id, { name: 'Science', schoolId: f.foreignSchool._id })).name, 'Science');
  assert.equal(await s.deleteSubject(f.admin, subject._id), true);
  await rejects(() => s.deleteSubject(f.admin, f.subject._id), 409);
  assert.equal((await s.listSubjects(f.superAdmin, { schoolId: f.school._id })).length, 1);
  assert.equal((await s.listSubjects(f.admin)).length, 1);
});

test('class and assignment lists intersect personal, teacher, year and class scopes', async () => {
  const s = f.services.academic;
  const second = await s.createClass(f.admin, { name: '10C', gradeLevel: 10, academicYearId: f.year._id });
  assert.deepEqual(ids(await s.listClasses(f.parent, { academicYearId: f.year._id })), [String(f.cls._id)]);
  assert.deepEqual(ids(await s.listClasses(f.teacher)), [String(f.cls._id)]);
  assert.equal((await s.listClasses(f.admin)).length, 2);
  await rejects(() => s.createAssignment(f.admin, {}), 400);
  const assignment = await s.createAssignment(f.admin, { teacherId: f.otherTeacher._id, classId: second._id, subjectId: f.subject._id, academicYearId: f.year._id });
  const updatedAssignment = await s.updateAssignment(f.admin, assignment._id, { teacherId: f.teacher._id });
  assert.equal(String(updatedAssignment.teacherId), String(f.teacher._id));
  assert.deepEqual(
    ids(await s.listAssignments(f.teacher, { academicYearId: f.year._id })).sort(),
    [String(f.assignment._id), String(updatedAssignment._id)].sort(),
  );
  assert.deepEqual(ids(await s.listAssignments(f.admin, { classId: second._id, academicYearId: f.year._id })), [String(assignment._id)]);
  assert.equal((await s.listAssignments(f.admin)).length, 2);
  const classRows = await s.listClasses(f.admin, { academicYearId: f.year._id });
  assert.equal(classRows.find((row) => String(row._id) === String(second._id)).isInUse, true);
  await rejects(() => s.deleteClass(f.admin, second._id), 409);
  assert.deepEqual(ids(await s.listStudentsInClass(f.parent, f.cls._id)), [String(f.student._id)]);
  assert.equal((await s.listStudentsInClass(f.teacher, f.cls._id)).length, 2);
  assert.equal(await s.deleteAssignment(f.admin, assignment._id), true);
  assert.equal(await f.models['teacher-assignment'].findById(assignment._id), null);
  await s.updateClass(f.admin, second._id, { status: 'INACTIVE' });
  await rejects(() => s.createAssignment(f.admin, { teacherId: f.teacher._id, classId: second._id, subjectId: f.subject._id, academicYearId: f.year._id }), 403);
});

test('role CRUD normalizes permissions and prevents changing ownership, code and system roles', async () => {
  const s = f.services.role;
  const role = await s.createRole(f.admin, { code: 'cov_role', name: 'Coverage role', level: 40, description: 'Initial', permissions: [{ resource: 'classes', actions: ['view'] }, { resource: 'classes', actions: ['view'] }] });
  assert.equal(role.code, 'COV_ROLE');
  assert.equal(String(role.schoolId), String(f.school._id));
  assert.deepEqual(role.permissions.find(p => p.resource === 'classes').actions, ['view']);
  const edited = await s.updateRole(f.admin, role._id, { name: 'Changed', description: 'Revised', status: 'ACTIVE', level: 45, permissions: [{ resource: 'classes', actions: ['view'] }], schoolId: f.foreignSchool._id });
  assert.equal(edited.name, 'Changed');
  assert.equal(edited.level, 45);
  assert.equal(String(edited.schoolId), String(f.school._id));
  assert.deepEqual(ids(await s.listRoles(f.admin, { q: 'COV_ROLE', status: 'ACTIVE' })), [String(role._id)]);
  assert.ok((await s.listAssignableRoles(f.admin)).some(row => row.code === role.code));
  assert.ok(s.getPermissionCatalog().resources.some(r => r.key === 'roles'));
  await rejects(() => s.updateRole(f.admin, role._id, { code: 'RENAMED' }), 400);
  await rejects(() => s.updateRole(f.admin, role._id, { level: 0 }), 403);
  const systemRole = await f.models.role.findOne({ code: 'STUDENT' });
  await rejects(() => s.updateRole(f.superAdmin, systemRole._id, { name: 'System edit' }), 400);
  await rejects(() => s.deleteRole(f.superAdmin, systemRole._id), 400);
  await rejects(() => s.updateRole(f.admin, id(), {}), 404);
  await rejects(() => s.deleteRole(f.admin, id()), 404);
  const user = await f.user('customrole', role.code);
  await rejects(() => s.deleteRole(f.admin, role._id), 400);
  await f.models.user.deleteOne({ _id: user._id });
  assert.equal(await s.deleteRole(f.admin, role._id), true);
  assert.equal(await f.models.role.findById(role._id), null);
});

test('delegation cannot elevate level, give unknown permissions or exceed the actor permission set', async () => {
  const s = f.services.role;
  await rejects(() => s.createRole(f.academic, { code: 'NO', name: 'No', level: 99 }), 403);
  await rejects(() => s.createRole(f.admin, { name: 'No code', level: 99 }), 400);
  await rejects(() => s.createRole(f.admin, { code: 'INVALID_LEVEL', name: 'Bad', level: 'NaN' }), 400);
  await rejects(() => s.createRole(f.admin, { code: 'ELEVATED', name: 'Bad', level: 0 }), 403);
  await rejects(() => s.createRole(f.admin, { code: 'STUDENT', name: 'Duplicate', level: 100 }), 400);
  await rejects(() => s.createRole(f.admin, { code: 'BAD_ARRAY', name: 'Bad', level: 99, permissions: {} }), 400);
  await rejects(() => s.createRole(f.admin, { code: 'BAD_RESOURCE', name: 'Bad', level: 99, permissions: [{ resource: 'unknown', actions: ['view'] }] }), 400);
  const delegate = await f.models.role.create({ code: 'COV_DELEGATE', name: 'Delegate', level: 30, schoolId: f.school._id, permissions: [{ resource: 'roles', actions: ['create', 'update', 'delete'] }, { resource: 'classes', actions: ['view'] }] });
  await f.services['role-permission-cache'].reload();
  const actor = { ...f.admin.toObject(), role: delegate.code };
  await rejects(() => s.createRole(actor, { code: 'COV_PEER', name: 'Peer', level: 30 }), 403);
  await rejects(() => s.assertCanManageLevel(actor, 30), 403);
  await rejects(() => s.createRole(actor, { code: 'COV_EXTRA', name: 'Extra', level: 40, permissions: [{ resource: 'grades', actions: ['update'] }] }), 403);
  const owned = await s.createRole(actor, { code: 'COV_CHILD', name: 'Child', level: 45, permissions: [{ resource: 'classes', actions: ['view'] }] });
  await rejects(() => s.updateRole(actor, owned._id, { level: 30 }), 403);
  await rejects(() => s.updateRole({ ...f.admin.toObject(), schoolId: f.foreignSchool._id }, owned._id, { name: 'Foreign' }), 403);
  const clusterRole = await s.createRole(f.clusterAdmin, { code: 'COV_CLUSTER', name: 'Cluster role', level: 45, permissions: [] });
  assert.equal(String(clusterRole.clusterId), String(f.cluster._id));
  await rejects(() => s.deleteRole({ ...f.clusterAdmin.toObject(), clusterId: f.otherCluster._id }, clusterRole._id), 403);
});

test('support tickets preserve school/cluster scope and validate assignment references', async () => {
  const s = f.services['admin-extra'];
  await rejects(() => s.createTicket(f.admin, {}), 400);
  const ticket = await s.createTicket(f.admin, { title: 'API issue', description: 'Reproducible', category: 'TECHNICAL', priority: 'HIGH' });
  const clusterTicket = await s.createTicket(f.clusterAdmin, { title: 'Cluster issue', description: 'Reproducible' });
  const globalTicket = await s.createTicket(f.superAdmin, { title: 'Global issue', description: 'Reproducible' });
  assert.equal(globalTicket.schoolId, null);
  const edited = await s.updateTicket(f.admin, ticket._id, { status: 'IN_PROGRESS', priority: 'LOW', resolution: 'Investigating', assignedTo: f.teacher._id, category: 'ACCOUNT', schoolId: f.foreignSchool._id });
  assert.equal(String(edited.schoolId), String(f.school._id));
  assert.equal(String(edited.assignedTo), String(f.teacher._id));
  await rejects(() => s.updateTicket(f.clusterAdmin, clusterTicket._id, { assignedTo: f.teacher._id }), 403);
  assert.equal(String((await s.updateTicket(f.superAdmin, globalTicket._id, { status: 'RESOLVED' })).assignedTo), String(f.superAdmin._id));
  assert.deepEqual(ids(await s.listTickets(f.admin, { status: 'IN_PROGRESS' })), [String(ticket._id)]);
  assert.equal((await s.listTickets(f.clusterAdmin)).length, 2);
  assert.equal((await s.listTickets(f.superAdmin, { status: 'RESOLVED' })).length, 1);
  await rejects(() => s.updateTicket(f.admin, id(), {}), 404);
});

test('template deployment is idempotent, synchronized after edits and invisible across clusters', async () => {
  const s = f.services['admin-extra'];
  await rejects(() => s.createTemplate(f.superAdmin, {}), 400);
  await rejects(() => s.createTemplate(f.admin, { name: 'Denied', type: 'TRANSCRIPT' }), 403);
  const system = await s.createTemplate(f.superAdmin, { name: 'System transcript', type: 'TRANSCRIPT', content: 'v1' });
  const local = await s.createTemplate(f.clusterAdmin, { name: 'Cluster transcript', type: 'TRANSCRIPT' });
  const foreign = await s.createTemplate({ ...f.clusterAdmin.toObject(), clusterId: f.otherCluster._id }, { name: 'Foreign transcript', type: 'TRANSCRIPT' });
  assert.equal((await s.listTemplates(f.superAdmin)).length, 3);
  assert.equal((await s.listTemplates(f.superAdmin, { type: 'TRANSCRIPT' })).length, 3);
  assert.deepEqual(new Set(ids(await s.listTemplates(f.admin, { type: 'TRANSCRIPT' }))), new Set([String(system._id), String(local._id)]));
  await s.applyTemplateToSchool(f.admin, f.school._id, local._id);
  await s.applyTemplateToSchool(f.admin, f.school._id, local._id);
  assert.equal((await f.models.school.findById(f.school._id)).appliedTemplateIds.length, 1);
  assert.equal(await f.models['template-deployment'].countDocuments(), 1);
  await s.updateTemplate(f.clusterAdmin, local._id, { name: 'Revised', content: 'v2', version: '2.0', isActive: true, type: 'GRADE_SHEET' });
  const [deployment] = await s.listTemplateDeployments(f.admin, { templateId: local._id });
  assert.equal(deployment.content, 'v2');
  assert.equal(deployment.version, '2.0');
  assert.equal(deployment.type, 'GRADE_SHEET');
  assert.equal((await s.listTemplateDeployments(f.admin)).length, 1);
  await rejects(() => s.applyTemplateToSchool(f.superAdmin, f.school._id, foreign._id), 403);
  await rejects(() => s.updateTemplate(f.admin, local._id, { content: 'forged' }), 403);
  await rejects(() => s.updateTemplate(f.superAdmin, id(), {}), 404);
  await s.updateTemplate(f.superAdmin, system._id, { isActive: false });
  await rejects(() => s.applyTemplateToSchool(f.admin, f.school._id, system._id), 404);
});

test('conduct upsert and personal/class filters protect other students and homerooms', async () => {
  const s = f.services['admin-extra'];
  await rejects(() => s.upsertConduct(f.admin, {}), 400);
  await rejects(() => s.upsertConduct(f.admin, { studentId: f.teacher._id, academicYearId: f.year._id, rating: 'TOT' }), 400);
  const data = { studentId: f.student._id, academicYearId: f.year._id, semester: 1, rating: 'TOT', comment: 'Progress' };
  const row = await s.upsertConduct(f.teacher, data);
  assert.equal(String(row.classId), String(f.cls._id));
  await s.upsertConduct(f.teacher, { ...data, rating: 'KHA' });
  assert.equal(await f.models['conduct-record'].countDocuments(), 1);
  assert.equal((await s.listConduct(f.parent, { studentId: f.student._id, semester: 1 }))[0].rating, 'KHA');
  assert.equal((await s.listConduct(f.teacher)).length, 1);
  assert.equal((await s.listConduct(f.student)).length, 1);
  assert.equal((await s.listConduct(f.peer)).length, 0);
});

test('subscription management persists defaults, custom limits and generated invoice periods', async () => {
  const s = f.services.subscription;
  await rejects(() => s.upsertSubscription(f.admin, {}), 403);
  await rejects(() => s.upsertSubscription(f.superAdmin, { schoolId: f.school._id }), 400);
  const sub = await s.upsertSubscription(f.superAdmin, { schoolId: f.school._id, plan: 'BASIC', maxStudents: 150, maxTeachers: 12, storageGb: 8, features: ['files'] });
  assert.equal(sub.maxStudents, 150);
  assert.equal((await s.listSubscriptions(f.superAdmin, { schoolId: f.school._id })).length, 1);
  assert.equal((await s.listSubscriptions(f.admin)).length, 1);
  await rejects(() => s.createInvoice(f.admin, { subscriptionId: sub._id }), 403);
  await rejects(() => s.createInvoice(f.superAdmin, { subscriptionId: id() }), 404);
  const invoice = await s.createInvoice(f.superAdmin, { subscriptionId: sub._id, note: 'Renewal' });
  assert.equal(invoice.amount, 2000000);
  assert.ok(invoice.periodEnd > invoice.periodStart);
  const custom = await s.createInvoice(f.superAdmin, { subscriptionId: sub._id, amount: 500, periodStart: '2026-01-01', periodEnd: '2027-01-01' });
  assert.equal(custom.amount, 500);
  assert.equal((await s.listInvoices(f.admin)).length, 2);
  assert.equal((await s.listInvoices(f.superAdmin, { schoolId: f.school._id })).length, 2);
});
