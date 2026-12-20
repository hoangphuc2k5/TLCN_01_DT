const { test } = require('node:test');
const assert = require('node:assert/strict');
const Admission = require('../../services/admin/admission.service');
const input = { schoolCode: 'COV', applicantName: 'Applicant', dateOfBirth: '2010-01-01', guardianName: 'Guardian', guardianPhone: '0901234567', requestedGrade: 10 };
const duplicate = () => Object.assign(new Error('concurrent tracking code'), { code: 11000 });
const create = write => new Admission({ persistence: { schoolFindOne: async () => ({ _id: 'school' }), createPublicCreate: write, rowFindOne: async () => null }, services: { 'data-scope': {} } });

test('admission tracking-code collisions retry and return the successfully persisted application', async () => {
  let attempts = 0;
  const row = await create(async value => { attempts += 1; if (attempts === 1) throw duplicate(); return value; }).createPublic(input);
  assert.equal(attempts, 2);
  assert.match(row.trackingCode, /^ADM-\d{4}-[A-F0-9]{8}$/);
  assert.equal(row.applicantName, 'Applicant');
});

test('admission stops after three collisions, preserves storage outages and returns 404 for absent tracking codes', async () => {
  let attempts = 0;
  await assert.rejects(() => create(async () => { attempts += 1; throw duplicate(); }).createPublic(input), error => error.statusCode === 500);
  assert.equal(attempts, 3);
  const outage = new Error('storage unavailable');
  await assert.rejects(() => create(async () => { throw outage; }).createPublic(input), error => error === outage);
  await assert.rejects(() => create().getPublic('unknown'), error => error.statusCode === 404);
});
