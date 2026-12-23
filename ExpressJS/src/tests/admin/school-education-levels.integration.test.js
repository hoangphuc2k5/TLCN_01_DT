const { test } = require('node:test');
const assert = require('node:assert/strict');
const backfill = require('../../../scripts/backfill-school-education-levels');
const businessFixture = require('../common/fixtures/business-fixture');

const f = businessFixture();
const makeSchool = (code, educationLevels) => f.services.tenant.createSchool(f.clusterAdmin, {
  name: code, code, subdomain: code.toLowerCase(), educationLevels,
});
const rejectStatus = (operation, status) => assert.rejects(operation, error => error.statusCode === status);

test('school configuration supports the six contiguous education level combinations', async () => {
  const configurations = [
    ['PRIMARY'], ['SECONDARY'], ['HIGH'], ['PRIMARY', 'SECONDARY'], ['SECONDARY', 'HIGH'], ['PRIMARY', 'SECONDARY', 'HIGH'],
  ];
  for (const [index, levels] of configurations.entries()) {
    const school = await makeSchool(`LEVEL${index}`, [...levels].reverse());
    assert.deepEqual(school.educationLevels, levels);
    const saved = await f.models.school.findById(school._id);
    assert.deepEqual(saved.educationLevels, levels);
    assert.equal(saved.schoolType, levels.length === 1 ? levels[0] : 'MULTI');
  }
  for (const levels of [[], ['PRIMARY', 'HIGH'], ['PRIMARY', 'PRIMARY'], ['OTHER'], 'PRIMARY', null]) {
    await rejectStatus(() => makeSchool('INVALID', levels), 400);
  }
});

test('list filters and counts stay within the actor cluster and include legacy schools', async () => {
  await makeSchool('LEVEL-PRIMARY', ['PRIMARY']);
  await makeSchool('LEVEL-HIGH', ['HIGH']);
  const schools = await f.services.tenant.listSchools(f.clusterAdmin, {
    clusterId: f.otherCluster._id, educationLevel: 'PRIMARY',
  });
  assert.deepEqual(schools.map(school => school.code).sort(), ['COVA', 'LEVEL-PRIMARY']);
  assert.deepEqual(await f.services.tenant.schoolEducationStats(f.clusterAdmin), {
    total: 3, counts: { PRIMARY: 2, SECONDARY: 1, HIGH: 2 },
  });
  assert.deepEqual(await f.services.tenant.schoolEducationStats(f.superAdmin, { clusterId: f.otherCluster._id }), {
    total: 1, counts: { PRIMARY: 1, SECONDARY: 1, HIGH: 1 },
  });
  assert.equal((await f.services.tenant.listSchools(f.clusterAdmin, { q: 'level-high', educationLevel: 'HIGH' })).length, 1);
  await rejectStatus(() => f.services.tenant.listSchools(f.clusterAdmin, { educationLevel: ['HIGH'] }), 400);
});

test('backfill preserves explicit, historical, and preschool data and can be repeated', async () => {
  const explicit = await makeSchool('EXPLICIT', ['SECONDARY', 'HIGH']);
  const oldSchool = await f.models.school.create({ name: 'Existing primary', code: 'OLD', subdomain: 'old', schoolType: 'PRIMARY', address: 'Original address' });
  const preschool = await f.models.school.create({ name: 'Existing preschool', code: 'PRE', subdomain: 'pre', schoolType: 'PRESCHOOL' });
  await f.models.school.collection.updateOne({ _id: f.foreignSchool._id }, { $unset: { schoolType: '' } });

  assert.equal(await backfill(f.models.school.collection), 3);
  assert.equal(await backfill(f.models.school.collection), 0);
  const rows = await f.models.school.find().lean();
  const find = id => rows.find(row => row._id.equals(id));
  assert.deepEqual(find(explicit._id).educationLevels, ['SECONDARY', 'HIGH']);
  assert.deepEqual(find(oldSchool._id).educationLevels, ['PRIMARY']);
  assert.equal(find(oldSchool._id).address, 'Original address');
  assert.equal(find(preschool._id).educationLevels, undefined);
  assert.deepEqual(find(f.foreignSchool._id).educationLevels, ['PRIMARY', 'SECONDARY', 'HIGH']);
  assert.equal(await f.models.class.countDocuments({ schoolId: f.school._id }), 1);
});

test('class grade validation follows the school and protects active classes during configuration changes', async () => {
  const tenant = f.services.tenant;
  const academic = f.services.academic;
  await rejectStatus(() => tenant.updateSchool(f.admin, f.school._id, { educationLevels: ['PRIMARY'] }), 409);
  await tenant.updateSchool(f.admin, f.school._id, { educationLevels: ['SECONDARY', 'HIGH'] });
  const create = (gradeLevel, name) => academic.createClass(f.admin, { name, gradeLevel, academicYearId: f.year._id });
  await rejectStatus(() => create(5, '5A'), 400);
  await rejectStatus(() => create(12.5, '12.5A'), 400);
  const class6 = await create(6, '6A');
  await rejectStatus(() => academic.updateClass(f.admin, class6._id, { gradeLevel: 1 }), 400);
  assert.equal((await academic.updateClass(f.admin, class6._id, { gradeLevel: 9 })).gradeLevel, 9);
  const classes = await academic.listClasses(f.superAdmin, { schoolId: f.school._id, gradeLevel: 9 });
  assert.deepEqual(classes.map(row => String(row._id)), [String(class6._id)]);
  assert.deepEqual(await academic.listClasses(f.admin, { schoolId: f.foreignSchool._id }), []);
});

test('concurrent school level narrowing and class creation cannot leave an unsupported active class', async () => {
  const results = await Promise.allSettled([
    f.services.tenant.updateSchool(f.admin, f.school._id, { educationLevels: ['SECONDARY', 'HIGH'] }),
    f.services.academic.createClass(f.admin, { name: '2A', gradeLevel: 2, academicYearId: f.year._id }),
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  const school = await f.models.school.findById(f.school._id);
  const class2 = await f.models.class.exists({ schoolId: f.school._id, gradeLevel: 2 });
  assert.equal(Boolean(class2), school.educationLevels === undefined);
});

test('a selected receiving level remains available until accepted students are placed', async () => {
  const transfer = await f.models['school-transfer'].create({
    studentId: f.student._id, studentName: f.student.name, fromSchoolId: f.foreignSchool._id,
    toSchoolId: f.school._id, gradeLevel: 9, fromEducationLevel: 'SECONDARY', toEducationLevel: 'SECONDARY',
    reason: 'Moving', requestedDate: new Date(), status: 'ACCEPTED', open: false, createdBy: f.admin._id,
  });
  await f.models.user.updateOne({ _id: f.student._id }, {
    $set: { classId: null, pendingSchoolTransferId: transfer._id },
  });
  await assert.rejects(
    () => f.services.tenant.updateSchool(f.admin, f.school._id, { educationLevels: ['HIGH'] }),
    error => error.statusCode === 409 && /chờ phân lớp/.test(error.message),
  );
});
