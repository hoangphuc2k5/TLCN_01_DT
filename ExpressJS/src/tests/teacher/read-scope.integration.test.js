const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const XLSX = require('xlsx');
process.env.JWT_SECRET = 'isolated-teacher-read-scope-test';
const f = require('../common/fixtures/business-fixture')();
const app = require('../../app');
let server, origin, lit, classB, classC, pupilB, pupilC;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  origin = `http://127.0.0.1:${server.address().port}/v1/api`;
});
beforeEach(async () => {
  lit = await f.models.subject.create({ schoolId: f.school._id, name: 'Literature', code: 'LIT' });
  classB = await f.models.class.create({ schoolId: f.school._id, academicYearId: f.year._id, name: '10B', gradeLevel: 10 });
  classC = await f.models.class.create({ schoolId: f.school._id, academicYearId: f.year._id, name: '10C', gradeLevel: 10 });
  pupilB = await f.user('pupil-b', 'STUDENT', { classId: classB._id });
  pupilC = await f.user('pupil-c', 'STUDENT', { classId: classC._id });
  await f.models['teacher-assignment'].create([
    { schoolId: f.school._id, academicYearId: f.year._id, teacherId: f.otherTeacher._id, classId: f.cls._id, subjectId: f.subject._id },
    ...[f.teacher, f.otherTeacher].map(actor => ({ schoolId: f.school._id, academicYearId: f.year._id, teacherId: actor._id, classId: classB._id, subjectId: lit._id })),
  ]);
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });
const response = (actor, method, path, body) => fetch(origin + path, { method, headers: {
  Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}`, 'Content-Type': 'application/json',
}, body: body === undefined ? undefined : JSON.stringify(body) });
const call = async (actor, method, path, body) => { const r = await response(actor, method, path, body); return { status: r.status, ...(await r.json()) }; };
const refs = () => ({ classId: String(f.cls._id), subjectId: String(f.subject._id), academicYearId: String(f.year._id) });
const exportedAttendance = async (actor, query = '') => {
  const r = await response(actor, 'GET', `/export/attendance${query}`); assert.equal(r.status, 200);
  const workbook = XLSX.read(Buffer.from(await r.arrayBuffer()), { type: 'buffer' });
  return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
};

for (const role of ['SUBJECT_TEACHER', 'HOMEROOM_TEACHER']) {
  test(`${role}: attendance history and Excel share subject/class scope, keeping homeroom oversight separate`, async () => {
    const actor = role === 'SUBJECT_TEACHER' ? f.otherTeacher : f.teacher;
    const create = (classId, subjectId, studentId, note, period, schoolId = f.school._id) => f.models.attendance.create({ schoolId, classId, subjectId, teacherId: actor._id, date: '2026-12-21', period, records: [{ studentId, status: 'PRESENT', note }] });
    const own = await create(f.cls._id, f.subject._id, f.student._id, 'A Math', 1);
    const homeLiterature = await create(f.cls._id, lit._id, f.student._id, 'A Literature', 2);
    const ownB = await create(classB._id, lit._id, pupilB._id, 'B Literature', 3);
    await create(classB._id, f.subject._id, pupilB._id, 'B Math forbidden', 4);
    await create(classB._id, null, pupilB._id, 'B unknown subject forbidden', 5);
    await create(classC._id, lit._id, pupilC._id, 'C forbidden', 6);
    await create(f.foreignClass._id, f.subject._id, f.foreignStudent._id, 'Foreign forbidden', 7, f.foreignSchool._id);
    const expected = [own, ownB, ...(role === 'HOMEROOM_TEACHER' ? [homeLiterature] : [])];
    const list = await call(actor, 'GET', '/attendance'); assert.equal(list.status, 200);
    assert.deepEqual(list.data.map(row => row._id).sort(), expected.map(row => String(row._id)).sort());
    assert.deepEqual((await exportedAttendance(actor)).map(row => row.GhiChu).sort(), expected.map(row => row.records[0].note).sort());
    for (const query of [`?classId=${classB._id}&subjectId=${f.subject._id}`, `?classId=${classC._id}`, `?schoolId=${f.foreignSchool._id}`]) {
      assert.deepEqual((await call(actor, 'GET', `/attendance${query}`)).data, []);
      assert.deepEqual(await exportedAttendance(actor, query), []);
    }
    await f.models['teacher-assignment'].deleteOne({ teacherId: actor._id, classId: classB._id, subjectId: lit._id });
    assert.deepEqual((await call(actor, 'GET', `/attendance?classId=${classB._id}`)).data, []);
    assert.deepEqual(await exportedAttendance(actor, `?classId=${classB._id}`), []);
    // Parent reads stay personal, and school staff retain their school-level oversight.
    const personal = await call(f.parent, 'GET', '/attendance');
    assert.ok(personal.data.every(row => row.records.every(record => record.studentId._id === String(f.student._id))));
    assert.equal((await call(f.admin, 'GET', '/attendance')).data.length, 6);
  });

  test(`${role}: a new-year assignment cannot expose old exam keys or attempts, or expire hidden attempts on read`, async () => {
    const actor = role === 'SUBJECT_TEACHER' ? f.otherTeacher : f.teacher;
    const created = await call(f.teacher, 'POST', '/exams', { ...refs(), title: 'Old exam', questions: [{ type: 'MCQ', prompt: 'Synthetic question', options: [{ key: 'A', text: 'A' }, { key: 'B', text: 'B' }], correctKey: 'A', points: 1 }] });
    assert.equal(created.status, 201, created.EM);
    const old = created.data;
    const attempt = await f.models['exam-attempt'].create({ schoolId: f.school._id, examId: old._id, studentId: f.student._id, status: 'IN_PROGRESS', startedAt: '2026-09-01', expiresAt: '2026-09-01', answers: [{ questionId: old.questions[0]._id, answerKey: 'A' }], maxScore: 1 });
    const next = await f.models['academic-year'].create({ schoolId: f.school._id, name: '2027-2028', startDate: '2027-08-01', endDate: '2028-07-01' });
    assert.equal((await call(f.admin, 'PUT', `/classes/${f.cls._id}`, { academicYearId: String(next._id) })).status, 200);
    await f.models['teacher-assignment'].deleteMany({ teacherId: actor._id, classId: f.cls._id });
    await f.models['teacher-assignment'].create({ schoolId: f.school._id, teacherId: actor._id, classId: f.cls._id, subjectId: f.subject._id, academicYearId: next._id });
    const fresh = await call(actor, 'POST', '/exams', { ...refs(), academicYearId: String(next._id), title: 'Current exam', questions: [] });
    assert.equal(fresh.status, 201, fresh.EM);
    const generic = await call(actor, 'POST', '/exams', { ...refs(), subjectId: null, academicYearId: String(next._id), title: 'Current general exam', questions: [] });
    assert.equal(generic.status, 201, generic.EM);
    const legacy = await f.models.exam.create({ schoolId: f.school._id, classId: f.cls._id, subjectId: f.subject._id, createdBy: actor._id, title: 'Missing year', questions: [] });
    assert.equal((await call(actor, 'GET', `/exams/${old._id}`)).status, 404);
    assert.equal((await call(actor, 'GET', `/exams/${legacy._id}`)).status, 404);
    assert.equal((await call(actor, 'PUT', `/exams/${old._id}`, { title: 'Forbidden' })).status, 404);
    const list = await call(actor, 'GET', '/exams'); assert.equal(list.status, 200);
    assert.deepEqual(list.data.map(row => row._id).sort(), [fresh.data._id, generic.data._id].sort());
    for (const path of ['/exam-attempts', `/exam-attempts?examId=${old._id}`]) assert.deepEqual((await call(actor, 'GET', path)).data, []);
    assert.equal((await f.models['exam-attempt'].findById(attempt._id)).status, 'IN_PROGRESS');
    assert.equal((await call(actor, 'POST', `/exam-attempts/${attempt._id}/grade`, { grades: [] })).status, 404);
    assert.equal((await call(f.admin, 'GET', `/exams/${old._id}`)).status, 200);
    await f.models['teacher-assignment'].create({ schoolId: f.school._id, teacherId: actor._id, classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id });
    const restored = await call(actor, 'GET', `/exams/${old._id}`); assert.equal(restored.status, 200); assert.equal(restored.data.questions[0].correctKey, 'A');
  });

  test(`${role}: homework dashboard follows the same current assignments and ownership as the list through revocation`, async () => {
    const actor = role === 'SUBJECT_TEACHER' ? f.otherTeacher : f.teacher;
    const create = (teacherId, classId, subjectId, title, extra = {}) => f.models.homework.create({ schoolId: f.school._id, academicYearId: f.year._id, teacherId, classId, subjectId, title, availableFrom: '2026-09-01', dueAt: '2027-05-31', status: 'PUBLISHED', ...extra });
    const ownA = await create(actor._id, f.cls._id, f.subject._id, 'Own A');
    const ownB = await create(actor._id, classB._id, lit._id, 'Own B');
    await create(actor._id, classB._id, f.subject._id, 'Wrong subject');
    await create(actor._id, classC._id, lit._id, 'Wrong class');
    await create(actor._id, f.foreignClass._id, f.subject._id, 'Foreign', { schoolId: f.foreignSchool._id, academicYearId: f.foreignYear._id });
    const peer = await create(role === 'SUBJECT_TEACHER' ? f.teacher._id : f.otherTeacher._id, classB._id, lit._id, 'Another author');
    await f.models['homework-submission'].create([
      { homeworkId: ownA._id, schoolId: f.school._id, studentId: f.student._id, status: 'SUBMITTED', answerText: 'A' },
      { homeworkId: ownA._id, schoolId: f.school._id, studentId: f.peer._id, status: 'UPLOADING' },
      { homeworkId: ownB._id, schoolId: f.school._id, studentId: pupilB._id, status: 'GRADED', score: 8 },
      { homeworkId: peer._id, schoolId: f.school._id, studentId: pupilB._id, status: 'SUBMITTED' },
    ]);
    const check = async (ids, expected) => {
      const list = await call(actor, 'GET', '/homeworks'); assert.equal(list.status, 200);
      assert.deepEqual(list.data.map(row => row._id).sort(), ids.map(String).sort());
      const dashboard = await call(actor, 'GET', '/dashboard'); assert.equal(dashboard.status, 200);
      assert.deepEqual(dashboard.data.analytics.assignments, { assignments: ids.length, ...expected });
    };
    await check([ownA._id, ownB._id], { submitted: 2, graded: 1, pendingUploads: 1 });
    await f.models['teacher-assignment'].deleteOne({ teacherId: actor._id, classId: f.cls._id, subjectId: f.subject._id });
    await check([ownB._id], { submitted: 1, graded: 1, pendingUploads: 0 });
    await f.models['teacher-assignment'].deleteMany({ teacherId: actor._id });
    await check([], { submitted: 0, graded: 0, pendingUploads: 0 });
    const staff = await call(f.admin, 'GET', '/dashboard'); assert.equal(staff.status, 200); assert.equal(staff.data.analytics.assignments.assignments, 5);
    const personal = await call(f.parent, 'GET', '/dashboard'); assert.equal(personal.status, 200); assert.equal(personal.data.analytics.assignments.submitted, 1);
  });
}
