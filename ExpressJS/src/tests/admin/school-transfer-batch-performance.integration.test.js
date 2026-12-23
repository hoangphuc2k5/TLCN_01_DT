const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const businessFixture = require('../common/fixtures/business-fixture');

const f = businessFixture();
const batchSize = 100;

async function observeDatabase(work) {
  const operations = [];
  const originalDebug = mongoose.get('debug');
  mongoose.set('debug', (collection, method) => operations.push(`${collection}.${method}`));
  const startedAt = performance.now();
  try {
    const result = await work();
    return { result, operations, milliseconds: Math.round(performance.now() - startedAt) };
  } finally {
    mongoose.set('debug', originalDebug);
  }
}

function assertBatchCost(t, name, individual, batch) {
  t.diagnostic(`${name}: ${individual.operations.length} MongoDB calls for 1 record, ${batch.operations.length} for ${batchSize} records (${batch.milliseconds} ms)`);
  assert.equal(individual.result.succeeded, 1);
  assert.equal(batch.result.succeeded, batchSize);
  assert.equal(batch.result.failed, 0);
  assert.ok(batch.operations.length <= individual.operations.length + 2,
    `${name} made additional database calls: ${batch.operations.join(', ')}`);
}

test('maximum-sized transfer batch uses bounded database calls for previews, creation and reception', async t => {
  const receivingPrincipal = await f.user('receiving-principal', 'SCHOOL_ADMIN', {
    schoolId: f.foreignSchool._id, clusterId: f.otherCluster._id,
  });
  const pupils = await f.models.user.insertMany(Array.from({ length: batchSize }, (_, index) => ({
    name: `Batch Pupil ${index}`, email: `batch-${index}@coverage.invalid`,
    role: 'STUDENT', schoolId: f.school._id, clusterId: f.cluster._id, classId: f.cls._id,
  })));
  await f.models.grade.insertMany([f.student, ...pupils].map(pupil => ({
    schoolId: f.school._id, academicYearId: f.year._id, classId: f.cls._id,
    studentId: pupil._id, subjectId: f.subject._id, teacherId: f.teacher._id, semester: 1,
    scores: [{ type: 'MIDTERM', score: 3 }], average: 3,
  })));
  await f.models.class.updateOne({ _id: f.foreignClass._id }, { maxStudents: batchSize + 10 });
  await f.models.subscription.create({
    schoolId: f.foreignSchool._id, plan: 'PREMIUM', maxStudents: batchSize + 10, status: 'ACTIVE',
  });
  const service = f.services['school-transfer'];
  const request = students => ({
    studentIds: students.map(student => student._id), toSchoolId: f.foreignSchool._id,
    toEducationLevel: 'HIGH', reason: 'Gia đình chuyển nơi ở', requestedDate: '2026-11-01',
  });
  const small = request([f.student]);
  const large = request(pupils);

  const smallPreview = await observeDatabase(() => service.previewCreate(f.admin, small));
  const largePreview = await observeDatabase(() => service.previewCreate(f.admin, large));
  assertBatchCost(t, 'Create preview', smallPreview, largePreview);

  const smallCreate = await observeDatabase(() => service.createBatch(f.admin, small));
  const largeCreate = await observeDatabase(() => service.createBatch(f.admin, large));
  assertBatchCost(t, 'Create batch', smallCreate, largeCreate);

  const decision = rows => ({
    ids: rows.result.results.map(row => row._id), action: 'accept', classId: f.foreignClass._id,
  });
  const smallDecision = decision(smallCreate);
  const largeDecision = decision(largeCreate);
  assert.equal(await f.models.notification.countDocuments({
    userId: receivingPrincipal._id, 'meta.transferId': { $in: largeDecision.ids },
  }), batchSize);
  const smallReview = await observeDatabase(() => service.previewDecisions(receivingPrincipal, smallDecision));
  const largeReview = await observeDatabase(() => service.previewDecisions(receivingPrincipal, largeDecision));
  assertBatchCost(t, 'Decision preview', smallReview, largeReview);
  assert.equal(await f.models.user.countDocuments({ _id: { $in: large.studentIds }, schoolId: f.school._id }), batchSize);

  const smallAccept = await observeDatabase(() => service.decideBatch(receivingPrincipal, smallDecision));
  const largeAccept = await observeDatabase(() => service.decideBatch(receivingPrincipal, largeDecision));
  assertBatchCost(t, 'Accept batch', smallAccept, largeAccept);
  assert.equal(await f.models.user.countDocuments({ _id: { $in: large.studentIds }, schoolId: f.foreignSchool._id }), batchSize);
  assert.equal(await f.models.grade.countDocuments({ studentId: { $in: large.studentIds }, schoolId: f.school._id }), batchSize);
  assert.equal(await f.models['school-transfer'].countDocuments({
    _id: { $in: largeDecision.ids }, status: 'ACCEPTED', open: false,
  }), batchSize);
  assert.equal(await f.models.notification.countDocuments({
    userId: f.admin._id, 'meta.transferId': { $in: largeDecision.ids }, 'meta.status': 'ACCEPTED',
  }), batchSize);
});
