const { test } = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');
const f = require('../fixtures/business-fixture')();
const oral = score => ({ type: 'ORAL', score, weight: 1 });
const payload = (scores, extra = {}) => ({ studentId: f.student._id, classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id, semester: 1, scores, ...extra });
const rejected = (work, status) => assert.rejects(work, reason => reason.statusCode === status);

test('student dashboard counts only distinct subjects with a grade, including zero and legacy scores', async () => {
  const subject = code => f.models.subject.create({ schoolId: f.school._id, code, name: code });
  const [legacy, empty, peerOnly] = await Promise.all(['LEGACY', 'EMPTY', 'PEER'].map(subject));
  const base = { schoolId: f.school._id, teacherId: f.teacher._id };
  await f.models.grade.create([
    { ...base, ...payload([oral(0)]), average: 0 },
    { ...base, ...payload([oral(8)], { semester: 2 }), average: 8 },
    { ...base, ...payload([oral(7)], { subjectId: legacy._id }) },
    { ...base, ...payload([], { subjectId: empty._id }) },
    { ...base, ...payload([oral(9)], { subjectId: peerOnly._id, studentId: f.peer._id }), average: 9 },
  ]);

  const dashboard = await f.services.dashboard.getDashboard(f.student);
  assert.equal(dashboard.stats.find(row => row.key === 'subjects').value, 2);
  assert.equal(dashboard.analytics.grades.sheetCount, 4);
  assert.equal(dashboard.analytics.grades.scoredCount, 3);
  assert.deepEqual(new Set(dashboard.grades.map(row => row.subjectId.code)), new Set(['MATH', 'LEGACY']));
  assert.ok(dashboard.grades.some(row => row.average === 0));
});

test('invalid grade identities and score payloads leave existing scores and the student revision unchanged', async () => {
  const grade = await f.services.grade.upsertGrade(f.teacher, payload([oral(8)]));
  const before = JSON.stringify(grade.scores);
  const revision = (await f.models.user.findById(f.student._id).select('+academicRevision')).academicRevision;
  for (const invalid of [payload(undefined), payload({}), payload([null]), payload([8]), payload([], { academicYearId: null })]) {
    await rejected(() => f.services.grade.upsertGrade(f.teacher, invalid), 400);
    assert.equal(JSON.stringify((await f.models.grade.findById(grade._id)).scores), before);
    assert.equal((await f.models.user.findById(f.student._id).select('+academicRevision')).academicRevision, revision);
  }
});

test('three oral scores contribute independently to the weighted semester average', async () => {
  const grade = await f.services.grade.upsertGrade(f.teacher, payload([
    oral(6), oral(8), oral(10), { type: 'QUIZ_15', score: 7, weight: 1 },
    { type: 'MIDTERM', score: 8, weight: 2 }, { type: 'FINAL', score: 9, weight: 3 },
  ]));
  assert.equal(grade.average, 8.22);
  assert.equal(grade.scores.filter(item => item.type === 'ORAL').length, 3);
  assert.equal((await f.services.grade.listGrades(f.teacher, { classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id, semester: 1 })).length, 1);
  assert.equal((await f.services.grade.listGrades(f.teacher, { classId: f.cls._id, semester: 2 })).length, 0);
});

test('upsert and append reject a fourth oral score without changing saved grades', async () => {
  const grade = await f.services.grade.upsertGrade(f.teacher, payload([oral(6), oral(7), oral(8)]));
  await rejected(() => f.services.grade.upsertGrade(f.teacher, payload([oral(1), oral(2), oral(3), oral(4)])), 400);
  await rejected(() => f.services.grade.addScore(f.teacher, grade._id, oral(9)), 400);
  const saved = await f.models.grade.findById(grade._id);
  assert.deepEqual(saved.scores.map(item => item.score), [6, 7, 8]);
  assert.equal(saved.average, 7);
});

test('concurrent appends cannot exceed three oral scores', async () => {
  const grade = await f.services.grade.upsertGrade(f.teacher, payload([oral(6), oral(7)]));
  const results = await Promise.allSettled([8, 9].map(score => f.services.grade.addScore(f.teacher, grade._id, oral(score))));
  assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(results.find(item => item.status === 'rejected').reason.statusCode, 400);
  assert.equal((await f.models.grade.findById(grade._id)).scores.filter(item => item.type === 'ORAL').length, 3);
});
test('oral slots persist across gaps and duplicate column positions cannot overwrite the saved row', async () => {
  const grade = await f.services.grade.upsertGrade(f.teacher, payload([{ ...oral(8.5), oralSlot: 2 }]));
  assert.equal(grade.scores[0].oralSlot, 2);
  await rejected(() => f.services.grade.upsertGrade(f.teacher, payload([{ ...oral(7), oralSlot: 2 }, { ...oral(8), oralSlot: 2 }])), 400);
  await rejected(() => f.services.grade.addScore(f.teacher, grade._id, { ...oral(7), oralSlot: 4 }), 400);
  assert.equal((await f.models.grade.findById(grade._id)).scores[0].score, 8.5);
});

test('grid version checks reject stale edits and stale creation while allowing blanking existing manual cells', async () => {
  const grade = await f.services.grade.upsertGrade(f.teacher, payload([oral(0)], { expectedUpdatedAt: null }));
  await rejected(() => f.services.grade.upsertGrade(f.teacher, payload([oral(9)], { expectedUpdatedAt: null })), 409);
  await f.models.grade.updateOne({ _id: grade._id }, { updatedAt: new Date(grade.updatedAt.getTime() + 1000) }, { timestamps: false });
  await rejected(() => f.services.grade.upsertGrade(f.teacher, payload([oral(9)], { expectedUpdatedAt: grade.updatedAt.toISOString() })), 409);
  const latest = await f.models.grade.findById(grade._id);
  const cleared = await f.services.grade.upsertGrade(f.teacher, payload([], { expectedUpdatedAt: latest.updatedAt.toISOString() }));
  assert.equal(cleared.average, null);
  assert.equal(cleared.classification, null);
  assert.equal(cleared.scores.length, 0);
  await rejected(() => f.services.grade.upsertGrade(f.teacher, payload([], { studentId: f.peer._id, expectedUpdatedAt: null })), 400);
});

test('clearing manual cells preserves server-owned homework scores and their provenance', async () => {
  const source = new (require('mongoose').Types.ObjectId)();
  const grade = await f.models.grade.create({ ...payload([oral(8), { type: 'QUIZ_15', score: 6, weight: 1, sourceSubmissionId: source }]), teacherId: f.teacher._id, schoolId: f.school._id });
  const saved = await f.services.grade.upsertGrade(f.teacher, payload([], { expectedUpdatedAt: grade.updatedAt.toISOString() }));
  assert.equal(saved.scores.length, 1);
  assert.equal(String(saved.scores[0].sourceSubmissionId), String(source));
  assert.equal(saved.average, 6);
});

test('Excel imports share the three-oral limit and do not persist a rejected group', async () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([1, 2, 3, 4].map(score => ({ studentCode: f.student.code, className: f.cls.name, subjectCode: f.subject.code, academicYear: f.year.name, semester: 1, type: 'ORAL', score, weight: 1 }))), 'Grades');
  const result = await f.services.import.importGrades(f.teacher, XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  assert.equal(result.failed, 4);
  assert.match(result.errors[0].message, /tối đa 3 điểm miệng/);
  assert.equal(await f.models.grade.countDocuments(), 0);
});
