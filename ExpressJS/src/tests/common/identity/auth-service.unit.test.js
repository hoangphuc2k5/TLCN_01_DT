const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const AuthService = require('../../../services/common/identity/auth.service');
const PhoneAuthService = require('../../../services/common/identity/phone-auth.service');
const RoleCache = require('../../../services/common/identity/role-permission-cache.service');
const rejects = (operation, status) => assert.rejects(operation, error => error.statusCode === status);

function env(t, changes) {
  const previous = Object.fromEntries(Object.keys(changes).map(key => [key, process.env[key]]));
  Object.assign(process.env, changes);
  t.after(() => { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
}
function auth(user, options = {}) {
  const events = [];
  const load = async filter => { events.push(['load', filter]); return user; };
  const service = new AuthService({
    persistence: { userFindOne: load, userFindOne2: load, userFindOne3: load, loginWithGoogleFindOne: load, userFindById: load, userUpdateById: async (id, update) => { events.push(['profile', id, update]); return user && { ...user, ...update }; } },
    repositories: { 'auth-security': { update: async (account, update) => { events.push(['identity', update]); return { ...account, ...update }; } } },
    services: {
      'auth-security': { beginLogin: async account => { events.push(['session', account]); return { access_token: 'issued-by-session-port', user: account }; } },
      'auth-throttle': { consume: async (...args) => { events.push(['consume', ...args]); return 'attempt'; }, release: async value => events.push(['release', value]) },
      'google-identity': { verify: async token => { assert.equal(token, 'provider-token'); return options.google || { sub: 'google-sub', email: 'google@gmail.com', picture: 'avatar-url', name: 'Google Name' }; } },
      'sso-identity': { verifyAssertion: token => { assert.equal(token, 'sso-assertion'); return { sub: 'employee-1', email: 'EMPLOYEE@example.com', name: 'Employee Name' }; } },
      'role-permission-cache': { getRole: async () => options.role || null, listLegacyPermissionsForRole: async () => ['VIEW_OWN_DATA'], getRoleLevel: async () => 99 },
      'password-policy': { hash: async value => 'hash:' + value },
    },
  });
  return { service, events };
}

test('password login rejects disabled policy, invalid inputs, unavailable accounts and wrong passwords', async t => {
  env(t, { ALLOW_PASSWORD_LOGIN: 'false', AUTH_GMAIL_ONLY: 'true' });
  await rejects(() => auth(null).service.login('user@gmail.com', 'password'), 403);
  process.env.ALLOW_PASSWORD_LOGIN = 'true';
  await rejects(() => auth(null).service.login(null, 'password'), 400);
  await rejects(() => auth(null).service.login('user@gmail.com', 'x'.repeat(1025)), 400);
  await rejects(() => auth(null).service.login('user@gmail.com', 'password'), 401);
  await rejects(() => auth({ status: 'INACTIVE' }).service.login('user@gmail.com', 'password'), 403);
  await rejects(() => auth({ status: 'ACTIVE', password: null }).service.login('user@gmail.com', 'password'), 400);
  const password = await bcrypt.hash('KnownPassword@123', 4);
  const { service, events } = auth({ _id: 'account', status: 'ACTIVE', password });
  await rejects(() => service.login('school@school.invalid', 'wrong'), 401);
  assert.ok(!events.some(event => event[0] === 'release' || event[0] === 'session'));
  const result = await service.login(' SCHOOL@school.invalid ', 'KnownPassword@123');
  assert.equal(result.access_token, 'issued-by-session-port');
  assert.deepEqual(events.at(-2), ['release', 'attempt']);
  assert.deepEqual(events.find(event => event[0] === 'load')[1], { email: 'school@school.invalid' });
});

test('Google login handles missing and locked accounts, subject fallback and provider profile linking', async () => {
  await rejects(() => auth(null).service.loginWithGoogle('provider-token'), 404);
  await rejects(() => auth({ status: 'INACTIVE' }).service.loginWithGoogle('provider-token'), 403);
  const { service, events } = auth({ _id: 'account', name: 'User placeholder', status: 'ACTIVE', password: 'existing-hash' });
  const result = await service.loginWithGoogle('provider-token');
  assert.equal(result.user.name, 'Google Name');
  assert.equal(result.user.avatar, 'avatar-url');
  assert.equal(result.user.authProvider, 'both');
  assert.equal(result.user.googleId, 'google-sub');
  assert.deepEqual(events.find(event => event[0] === 'identity')[1], { googleId: 'google-sub', authProvider: 'both', avatar: 'avatar-url', name: 'Google Name' });
  assert.equal((await auth({ name: 'Existing', status: 'ACTIVE', avatar: 'keep' }).service.loginWithGoogle('provider-token')).user.authProvider, 'google');
});

test('SSO linking rejects missing or inactive accounts and preserves identity normalization', async () => {
  await rejects(() => auth(null).service.loginWithSso('sso-assertion'), 404);
  await rejects(() => auth({ status: 'INACTIVE' }).service.loginWithSso('sso-assertion'), 403);
  const { service, events } = auth({ _id: 'account', name: 'User placeholder', status: 'ACTIVE', password: null });
  const result = await service.loginWithSso('sso-assertion');
  assert.equal(result.user.ssoSubject, 'employee-1');
  assert.equal(result.user.name, 'Employee Name');
  assert.equal(result.user.authProvider, 'sso');
  assert.deepEqual(events[0], ['load', { $or: [{ ssoSubject: 'employee-1' }, { email: 'employee@example.com' }] }]);
});

test('profile updates allow only profile fields and getMe removes security material with role fallbacks', async () => {
  await rejects(() => auth(null).service.getMe('missing'), 404);
  await rejects(() => auth(null).service.updateProfile('missing', { name: 'Missing' }), 404);
  const user = { _id: 'account', name: 'Name', role: 'CUSTOM', password: 'private', security: { mustChangePassword: true, totpSecretEncrypted: 'private' } };
  const { service, events } = auth(user);
  const updated = await service.updateProfile('account', { name: 'Revised', phone: '123', address: 'A', avatar: 'B', bio: 'C', dateOfBirth: '2000-01-01', gender: 'OTHER', role: 'SUPER_ADMIN', schoolId: 'forged', password: 'forged' });
  assert.equal(updated.name, 'Revised');
  assert.equal(updated.role, 'CUSTOM');
  assert.equal(updated.password, undefined);
  assert.equal(events[0][2].schoolId, undefined);
  const me = await service.getMe('account');
  assert.equal(me.mustChangePassword, true);
  assert.equal(me.roleLabel, 'CUSTOM');
  assert.equal(me.roleLevel, 99);
  assert.equal(me.password, undefined);
  assert.equal(me.security, undefined);
  assert.deepEqual(me.permissions, ['VIEW_OWN_DATA']);
  const customRole = await auth(user, { role: { name: 'Custom label', level: 25, permissions: [{ resource: 'classes', actions: ['view'] }] } }).service.getMe('account');
  assert.equal(customRole.roleLabel, 'Custom label');
  assert.equal(customRole.roleLevel, 25);
});

test('phone normalization supports local/international forms and rejects malformed destinations', async t => {
  env(t, { NODE_ENV: 'test', JWT_SECRET: 'phone-functional-test' });
  let account = { _id: 'user', status: 'ACTIVE' };
  let challenge;
  const deliveries = [];
  const updates = [];
  const service = new PhoneAuthService({
    persistence: {
      userFindOne: async () => account,
      challengeCreate: async data => { challenge = { ...data, _id: '000000000000000000000001' }; return challenge; },
      challengeFindOne: async () => challenge,
      verifyCodeUpdateOne: async (...args) => updates.push(args),
      userFindOne2: async () => account,
    },
    services: { 'auth-security': { beginLogin: async user => ({ user }) }, 'notification-delivery': { deliverChannel: async (...args) => { deliveries.push(args); return { sent: true }; } } },
  });
  for (const value of ['090 123 4567', '84901234567', '901234567', '+84901234567']) assert.equal(service.normalizePhone(value), '+84901234567');
  assert.equal(service.normalizePhone('+44 7700 900123'), '+447700900123');
  assert.throws(() => service.normalizePhone(''), error => error.statusCode === 400);
  assert.throws(() => service.normalizePhone('not-a-phone'), error => error.statusCode === 400);
  for (const phone of ['0901234567', '84901234567', '+84901234567']) assert.ok(service.getPhoneVariants(phone).includes('901234567'));
  assert.deepEqual(service.getPhoneVariants(''), []);
  await rejects(() => service.requestCode('0901234567', 'EMAIL'), 400);
  account = null;
  await rejects(() => service.requestCode('0901234567'), 404);
  account = { _id: 'user', status: 'ACTIVE' };
  const issued = await service.requestCode('0901234567', 'zalo');
  assert.equal(issued.channel, 'ZALO');
  assert.match(issued.devCode, /^\d{6}$/);
  assert.notEqual(challenge.codeHash, issued.devCode);
  assert.equal(deliveries[0][1], '+84901234567');
  account = null;
  await rejects(() => service.verifyCode(issued.challengeId, issued.devCode), 401);
  assert.equal(updates[0][1].$inc.attempts, 1);
  assert.ok(updates[0][1].$set.consumedAt instanceof Date);
  process.env.NODE_ENV = 'production';
  account = { _id: 'user', status: 'ACTIVE' };
  assert.equal((await service.requestCode('+84901234567')).devCode, undefined);
});

test('role cache exposes synchronous levels, absence defaults and legacy permission conversion', async () => {
  let roles = [{ code: 'READER', name: 'Reader', level: 42, status: 'ACTIVE', permissions: [{ resource: 'classes', actions: ['view'] }] }];
  const cache = new RoleCache({ persistence: { rolesFind: async () => roles } });
  assert.equal(cache.hasPermissionLegacySync('READER', 'MANAGE_CLASSES'), false);
  assert.equal(cache.getRoleLevelSync('NO_SUCH_ROLE'), 999);
  await cache.ensureLoaded();
  assert.equal(await cache.hasPermissionLegacy('SUPER_ADMIN', 'MANAGE_CLASSES'), true);
  assert.equal(await cache.hasPermissionLegacy('READER', 'MANAGE_CLASSES'), false);
  assert.equal(cache.getRoleLevelSync('READER'), 42);
  assert.equal((await cache.listLegacyPermissionsForRole('READER')).includes('VIEW_OWN_DATA'), false);
  assert.equal(await cache.getRoleLevel('UNKNOWN'), 999);
  assert.equal(cache.normalizeRoleDoc(null), null);
  roles = [];
  cache.invalidate();
  assert.equal(await cache.getRole('READER'), null);
});

test('public auth configuration reports feature flags without exposing configured secrets', t => {
  env(t, { APP_NAME: 'Coverage School', GOOGLE_CLIENT_ID: 'public-client', ALLOW_PASSWORD_LOGIN: 'false', AUTH_GMAIL_ONLY: 'false', PHONE_LOGIN_ENABLED: 'false', ENTERPRISE_SSO_SECRET: 'private-sso-secret' });
  assert.deepEqual(auth(null).service.getAuthConfig(), { appName: 'Coverage School', googleClientId: 'public-client', allowPasswordLogin: false, gmailOnly: false, phoneLogin: false, enterpriseSso: true });
});
