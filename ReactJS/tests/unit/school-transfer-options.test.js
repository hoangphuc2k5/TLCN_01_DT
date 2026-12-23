import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeOptions, schoolEducationLevels } from '../../src/utils/education-levels.js';
import { acceptanceEducationLevels, destinationOptions, transferActions, transferStatus } from '../../src/features/users/school-transfer-options.js';

const school = (_id, educationLevels) => ({ _id, educationLevels });
const schoolTypes = [
  ['PRIMARY'], ['SECONDARY'], ['HIGH'],
  ['PRIMARY', 'SECONDARY'], ['SECONDARY', 'HIGH'], ['PRIMARY', 'SECONDARY', 'HIGH'],
];

test('every supported source and destination school type exposes only same-level or adjacent upward transfers', () => {
  const allowed = { PRIMARY: ['PRIMARY', 'SECONDARY'], SECONDARY: ['SECONDARY', 'HIGH'], HIGH: ['HIGH'] };
  for (const fromLevels of schoolTypes) {
    for (const toLevels of schoolTypes) {
      const source = school('source', fromLevels);
      const destination = school('destination', toLevels);
      for (const educationLevel of fromLevels) {
        const student = { schoolId: 'source', educationLevel };
        const options = destinationOptions([source, destination], [student]);
        const levels = toLevels.filter(level => allowed[educationLevel].includes(level));
        assert.deepEqual(options, levels.length ? [{ ...destination, levels }] : []);
      }
    }
  }
});

test('a mixed selection preserves destinations where at least one student can transfer', () => {
  const primary = school('primary', ['PRIMARY']);
  const high = school('high', ['HIGH']);
  const secondary = school('secondary', ['SECONDARY']);
  assert.deepEqual(destinationOptions([primary, high, secondary], [
    { schoolId: primary._id, educationLevel: 'PRIMARY' },
    { schoolId: high._id, educationLevel: 'HIGH' },
  ]), [{ ...secondary, levels: ['SECONDARY'] }]);
});

test('legacy school defaults preserve eligible grades and high school begins at grade 10', () => {
  assert.deepEqual(schoolEducationLevels({ schoolType: 'MULTI' }), ['PRIMARY', 'SECONDARY', 'HIGH']);
  assert.deepEqual(schoolEducationLevels({ schoolType: 'PRESCHOOL' }), []);
  assert.deepEqual(gradeOptions(['HIGH']).map(({ value }) => value), [10, 11, 12]);
});

test('a receiving principal can choose a final level valid for all chosen applicants', () => {
  const toSchoolId = school('destination', ['PRIMARY', 'SECONDARY', 'HIGH']);
  const primary = { toSchoolId, fromEducationLevel: 'PRIMARY' };
  const secondary = { toSchoolId, fromEducationLevel: 'SECONDARY' };
  const high = { toSchoolId, fromEducationLevel: 'HIGH' };
  assert.deepEqual(acceptanceEducationLevels([primary]), ['PRIMARY', 'SECONDARY']);
  assert.deepEqual(acceptanceEducationLevels([primary, secondary]), ['SECONDARY']);
  assert.deepEqual(acceptanceEducationLevels([primary, high]), []);
  assert.deepEqual(acceptanceEducationLevels([secondary, { ...high, toSchoolId: school('other', ['HIGH']) }]), []);
});

test('receiving actions require the principal of the destination and retain legacy release', () => {
  const permissionEntries = [{ resource: 'users', actions: ['update'] }];
  const principal = schoolId => ({ role: 'SCHOOL_ADMIN', schoolId, permissionEntries });
  const incoming = { fromSchoolId: { _id: 'source' }, toSchoolId: { _id: 'destination' }, status: 'PENDING', open: true, sentAt: '2026-11-01' };
  assert.deepEqual(transferActions(principal('destination'), incoming), ['start', 'accept', 'reject']);
  assert.deepEqual(transferActions(principal('source'), incoming), ['cancel']);
  assert.deepEqual(transferActions({ role: 'SUPER_ADMIN' }, incoming), ['cancel']);
  assert.deepEqual(transferActions(principal('source'), { ...incoming, sentAt: null }), ['approve', 'cancel']);
  assert.deepEqual(transferActions(principal('destination'), { ...incoming, status: 'ACCEPTED', open: false }), ['assign']);
  assert.equal(transferStatus({ ...incoming, sentAt: null }).label, 'Chờ trường đi duyệt');
});
