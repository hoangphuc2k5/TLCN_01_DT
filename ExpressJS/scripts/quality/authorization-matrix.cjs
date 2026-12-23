// Explicitly run with node --test. This is a gate observation matrix, not an object-scope proof.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');
Object.assign(process.env, { NODE_ENV: 'test', JWT_SECRET: 'isolated-authorization-matrix',
  SMS_GATEWAY_URL: '', ZALO_GATEWAY_URL: '', PUSH_GATEWAY_URL: '', TENANT_BASE_DOMAIN: '' });
const f = require('../../src/tests/common/fixtures/business-fixture')();
const app = require('../../src/app');
const { rows, output, csv } = require('./authorization-inventory.cjs');
const { LEGACY_PERMISSION_MAP } = require('../../src/config/constants/permission-catalog.config');
const { defaultRolePermissions } = require('../../src/config/constants/default-role-permissions.config');
const roles = ['SUPER_ADMIN', 'CLUSTER_ADMIN', 'SCHOOL_ADMIN', 'ACADEMIC_AFFAIRS', 'HOMEROOM_TEACHER', 'SUBJECT_TEACHER', 'ACCOUNTANT', 'LIBRARIAN', 'STUDENT', 'PARENT', 'AUDIT_EMPTY'];
let server, origin;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}/v1/api`;
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });
const call = async (actor, method, url, body) => {
  const token = actor ? jwt.sign({ _id: actor._id }, process.env.JWT_SECRET) : null;
  const response = await fetch(origin + url, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const text = await response.text();
  let data; try { data = JSON.parse(text); } catch { data = {}; }
  return { status: response.status, data: data.data, message: data.EM };
};
const has = (role, resource, action) => role === 'SUPER_ADMIN' || (defaultRolePermissions(role) || []).some(entry => entry.resource === resource && entry.actions.includes(action));
const expectedGuard = (row, role) => {
  if (role === 'ANONYMOUS') return null;
  const guards = [...row.middleware.matchAll(/authorizePermissionAction\((\[[^\]]+\]|'[^']+'|"[^"]+"),\s*([^)]*)\)/g)];
  for (const guard of guards) {
    const actions = [...guard[1].matchAll(/['"]([^'"]+)['"]/g)].map(match => match[1]);
    const mappings = [...guard[2].matchAll(/PERMISSIONS\.(\w+)/g)].map(match => LEGACY_PERMISSION_MAP[match[1]]);
    if (!mappings.some(mapping => mapping && actions.every(action => mapping.actions.includes(action) && has(role, mapping.resource, action)))) return false;
  }
  const alias = row.middleware.match(/permission\('([^']+)'\)/);
  if (alias && !has(role, 'users', alias[1])) return false;
  const roleGuard = row.middleware.match(/authorizeRoles\(([^)]+)\)/);
  if (roleGuard && ![...roleGuard[1].matchAll(/ROLES\.(\w+)/g)].some(match => match[1] === role)) return false;
  const read = row.middleware.match(/authorizeRead\('([^']+)'([^)]*)\)/);
  if (read) {
    const personal = /personal:\s*true/.test(read[2]);
    const configured = read[2].match(/personalRoles:\s*\[([^\]]+)\]/);
    const personalRoles = configured ? [...configured[1].matchAll(/['"]([^'"]+)['"]|ROLES\.(\w+)/g)].map(match => match[1] || match[2]) : ['STUDENT', 'PARENT'];
    if (!has(role, read[1], 'view') && !(personal && personalRoles.includes(role) && has(role, 'own_data', 'view'))) return false;
  }
  return guards.length || alias || roleGuard || read ? true : null;
};
const skipReason = row => {
  if (row.path.startsWith('/auth/') && !['/auth/me', '/auth/security', '/auth/config'].includes(row.path)) return 'identity lifecycle: dedicated integration tests';
  if (row.path.startsWith('/online-payments/vnpay/') || row.path.includes('/webhook/')) return 'external callback: dedicated contract tests';
  if (row.path === '/notifications/stream') return 'long-lived stream: dedicated realtime tests';
  if (row.path.startsWith('/admissions/public')) return 'public admissions: dedicated integration tests';
  if (row.path === '/fees/reminders/run') return 'notification enqueue: dedicated accounting tests';
  return '';
};
const publicPath = url => ['/health', '/auth/config'].includes(url);

test('all registered routes have a classified gate observation for all default roles, an empty role and anonymous', async () => {
  await f.models.role.deleteMany({ code: 'AUDIT_EMPTY' });
  await f.models.role.create({ code: 'AUDIT_EMPTY', name: 'Audit empty role', level: 90, schoolId: f.school._id, permissions: [] });
  await f.services['role-permission-cache'].reload();
  const existing = [f.superAdmin, f.clusterAdmin, f.admin, f.academic, f.teacher, f.otherTeacher, f.student, f.parent];
  const actors = new Map(existing.map(actor => [actor.role, actor]));
  for (const role of roles.filter(role => !actors.has(role))) actors.set(role, await f.user(`matrix-${role.toLowerCase()}`, role));
  const observations = [];
  for (const row of rows) {
    const skipped = skipReason(row);
    for (const role of ['ANONYMOUS', ...roles]) {
      if (skipped) { observations.push({ method: row.method, path: row.path, role, status: '', evidence: 'NOT_EXECUTED', note: skipped }); continue; }
      const url = row.path.replace(/:type\b/g, 'grades').replace(/:format\b/g, 'docx').replace(/:[A-Za-z]+/g, '000000000000000000000001');
      const response = await call(actors.get(role), row.method, url, ['GET', 'DELETE'].includes(row.method) ? undefined : {});
      const guard = expectedGuard(row, role);
      const evidence = role === 'ANONYMOUS' && !publicPath(row.path) ? 'AUTHENTICATION_DENIAL' : guard === false ? 'DECLARED_RBAC_DENIAL' : 'GATE_OBSERVATION_ONLY';
      observations.push({ method: row.method, path: row.path, role, status: response.status, evidence, note: guard === true ? '400/404/403 do not prove valid-object access or scope' : '' });
      if (evidence === 'AUTHENTICATION_DENIAL') assert.equal(response.status, 401, `${row.method} ${row.path} anonymous`);
      if (guard === false) assert.equal(response.status, 403, `${row.method} ${row.path} ${role}: ${response.message}`);
      assert.ok(response.status < 500, `${row.method} ${row.path} ${role}: unexpected ${response.status}`);
    }
  }
  fs.writeFileSync(path.join(output, 'gate-matrix.csv'), [csv(Object.keys(observations[0])), ...observations.map(row => csv(Object.values(row)))].join('\n') + '\n');
  const summary = { routeCount: rows.length, roles: ['ANONYMOUS', ...roles], cells: observations.length,
    executed: observations.filter(row => row.status !== '').length, skipped: observations.filter(row => row.status === '').length,
    authenticationDenials: observations.filter(row => row.evidence === 'AUTHENTICATION_DENIAL').length,
    declaredRbacDenials: observations.filter(row => row.evidence === 'DECLARED_RBAC_DENIAL').length,
    gateOnly: observations.filter(row => row.evidence === 'GATE_OBSERVATION_ONLY').length,
    caveat: 'Gate observations with empty bodies and sentinel IDs do not prove object scope. See dedicated integration tests and profile observations.' };
  fs.writeFileSync(path.join(output, 'gate-summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log('MATRIX_SUMMARY ' + JSON.stringify(summary));
});

test('privilege delegation, role ownership, account hierarchy and self-profile injection', async () => {
  const granted = await call(f.admin, 'POST', '/roles', { code: 'AUDIT_DELEGATE', name: 'Synthetic delegate', level: 60, permissions: [{ resource: 'grades', actions: ['update'] }] });
  assert.equal(granted.status, 403); assert.equal(await f.models.role.countDocuments({ code: 'AUDIT_DELEGATE' }), 0);
  const system = await f.models.role.findOne({ code: 'SUPER_ADMIN' });
  assert.equal((await call(f.admin, 'PUT', `/roles/${system._id}`, { permissions: [] })).status, 403);
  assert.equal((await call(f.admin, 'PUT', `/users/${f.superAdmin._id}`, { role: 'STUDENT', schoolId: String(f.school._id) })).status, 403);
  assert.equal((await call(f.admin, 'PUT', `/users/${f.admin._id}`, { role: 'SUPER_ADMIN' })).status, 403);
  const accountant = await f.user('hierarchy-accountant', 'ACCOUNTANT');
  assert.equal((await call(f.academic, 'PUT', `/users/${accountant._id}`, { name: 'Forbidden' })).status, 403);
  assert.equal((await call(f.clusterAdmin, 'PUT', `/users/${f.student._id}`, { name: 'Forbidden' })).status, 403);
  const ownRole = await call(f.admin, 'POST', '/roles', { code: 'AUDIT_OWNED', name: 'Synthetic owned role', level: 60, permissions: [{ resource: 'grades', actions: ['view'] }] });
  assert.equal(ownRole.status, 201, ownRole.message);
  const foreignAdmin = await f.user('foreign-admin', 'SCHOOL_ADMIN', { schoolId: f.foreignSchool._id, clusterId: f.otherCluster._id });
  assert.equal((await call(foreignAdmin, 'PUT', `/roles/${ownRole.data._id}`, { name: 'Forbidden' })).status, 403);
  assert.equal((await call(f.admin, 'PUT', `/roles/${ownRole.data._id}`, { schoolId: String(f.foreignSchool._id), clusterId: String(f.otherCluster._id), isSystem: true, name: 'Allowed label' })).status, 200);
  const persistedRole = await f.models.role.findById(ownRole.data._id);
  assert.equal(String(persistedRole.schoolId), String(f.school._id)); assert.equal(persistedRole.isSystem, false);
  assert.equal((await call(foreignAdmin, 'POST', '/users', { name: 'Foreign role user', email: 'foreign-role@coverage.invalid', password: 'Synthetic@Test123', role: 'AUDIT_OWNED' })).status, 403);
  const profile = await call(f.student, 'PUT', '/auth/profile', { name: 'Updated name', role: 'SUPER_ADMIN', schoolId: String(f.foreignSchool._id), parentOf: [String(f.peer._id)] });
  assert.equal(profile.status, 200, profile.message);
  const persistedStudent = await f.models.user.findById(f.student._id);
  assert.equal(persistedStudent.role, 'STUDENT'); assert.equal(String(persistedStudent.schoolId), String(f.school._id)); assert.deepEqual(persistedStudent.parentOf, []);
  console.log('PRIVILEGE_CHECKS confirmed: delegation, system-role ownership, higher accounts, self-elevation, academic restrictions, cluster restrictions, foreign custom roles, immutable ownership, self-profile allowlist');
});

test('business-policy observations: contact book outside homeroom and appointments with an unrelated teacher', async () => {
  const anotherClass = await f.models.class.create({ schoolId: f.school._id, academicYearId: f.year._id, name: '10C', gradeLevel: 10 });
  const anotherStudent = await f.user('policy-student', 'STUDENT', { classId: anotherClass._id });
  await f.models['teacher-assignment'].create({ schoolId: f.school._id, academicYearId: f.year._id, teacherId: f.teacher._id, classId: anotherClass._id, subjectId: f.subject._id });
  const entry = await call(f.teacher, 'POST', '/contact-books', { classId: String(anotherClass._id), studentId: String(anotherStudent._id), academicYearId: String(f.year._id), periodType: 'WEEK', periodKey: 'AUDIT-WEEK', teacherNote: 'Synthetic policy observation' });
  assert.equal(entry.status, 201, entry.message);
  assert.equal((await call(f.teacher, 'PATCH', `/contact-books/${entry.data._id}/publish`, {})).status, 200);
  assert.equal(await f.models['teacher-assignment'].countDocuments({ teacherId: f.otherTeacher._id }), 0);
  const appointment = await call(f.parent, 'POST', '/appointments', { studentId: String(f.student._id), teacherId: String(f.otherTeacher._id), scheduledAt: new Date(Date.now() + 86400000).toISOString(), reason: 'Synthetic consultation' });
  assert.equal(appointment.status, 201, appointment.message);
  assert.equal((await call(f.otherTeacher, 'PATCH', `/appointments/${appointment.data._id}/review`, { status: 'CONFIRMED' })).status, 200);
  assert.equal((await call(f.teacher, 'PATCH', `/appointments/${appointment.data._id}/review`, { status: 'CONFIRMED' })).status, 403);
  fs.writeFileSync(path.join(output, 'policy-observations.json'), JSON.stringify({
    contactBook: { outsideHomeroomButAssignedClass: 'create 201 / publish 200', classification: 'business rule requires decision' },
    appointment: { unrelatedSameSchoolTeacher: 'create 201 / assigned recipient confirms 200', otherTeacher: 403, classification: 'business rule requires decision' },
  }, null, 2) + '\n');
});
