const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const f = require('./fixtures/business-fixture')();
const id = () => new Types.ObjectId();
const rejects = (operation, status) => assert.rejects(operation, error => error.statusCode === status);

test('cluster announcements preserve scope and can only be deleted by a scoped administrator', async () => {
  const s = f.services.announcement;
  const row = await s.createAnnouncement(f.clusterAdmin, { title: 'Cluster news', content: 'Message' });
  assert.equal(row.scope, 'CLUSTER');
  assert.equal(String(row.clusterId), String(f.cluster._id));
  assert.equal((await s.listAnnouncements(f.clusterAdmin)).length, 1);
  assert.equal((await s.listAnnouncements(f.superAdmin)).length, 1);
  await rejects(() => s.createAnnouncement(f.superAdmin, { title: 'Missing cluster', content: 'Text', scope: 'CLUSTER', clusterId: id() }), 400);
  await rejects(() => s.deleteAnnouncement({ ...f.admin.toObject(), schoolId: f.foreignSchool._id }, row._id), 403);
  await rejects(() => s.deleteAnnouncement(f.admin, id()), 404);
  assert.equal(await s.deleteAnnouncement(f.clusterAdmin, row._id), true);
  assert.equal(await f.models.announcement.findById(row._id), null);
});

test('equipment updates validate quantities/status and lists apply category and status together', async () => {
  const s = f.services.equipment;
  const row = await s.createEquipment(f.admin, { code: 'projector', name: 'Projector', quantity: 2 });
  const edited = await s.updateEquipment(f.admin, row._id, { name: 'Projector revised', category: 'CLASSROOM', serialNumber: 'SN1', location: 'Room A', purchaseDate: '2026-01-01', warrantyUntil: '2028-01-01', note: 'Ready', quantity: 3, status: 'in_use', schoolId: f.foreignSchool._id });
  assert.equal(edited.quantity, 3);
  assert.equal(edited.status, 'IN_USE');
  assert.equal(String(edited.schoolId), String(f.school._id));
  assert.equal((await s.listEquipment(f.admin, { status: 'in_use', category: 'CLASSROOM' })).length, 1);
  await rejects(() => s.updateEquipment(f.student, row._id, {}), 403);
  await rejects(() => s.updateEquipment(f.admin, id(), {}), 404);
  await rejects(() => s.updateEquipment(f.admin, row._id, { quantity: 0 }), 400);
  await rejects(() => s.updateEquipment(f.admin, row._id, { status: 'UNKNOWN' }), 400);
});

test('payroll period/status filtering and reward type filtering exclude other records', async () => {
  const payroll = f.services.payroll;
  const row = await payroll.create(f.admin, { employeeId: f.teacher._id, period: '2026-12', baseSalary: 1000 });
  assert.deepEqual((await payroll.list(f.admin, { period: '2026-12', status: 'draft' })).map(item => String(item._id)), [String(row._id)]);
  assert.equal((await payroll.list(f.admin, { period: '2026-11' })).length, 0);
  await rejects(() => f.services.reward.list(f.admin, { type: 'INVALID' }), 400);
  assert.deepEqual(await f.services.reward.list(f.admin, { type: 'reward' }), []);
});

test('contact book drafts can be revised, published once and cannot be edited by a different assigned teacher', async () => {
  const s = f.services['contact-book'];
  const payload = { classId: f.cls._id, studentId: f.student._id, academicYearId: f.year._id, periodType: 'MONTH', periodKey: '2026-12', academicSummary: 'Initial' };
  const row = await s.create(f.teacher, payload);
  const revised = await s.update(f.teacher, row._id, { ...payload, academicSummary: ' Improved ', attendanceSummary: 'Present', conductSummary: 'Good', teacherNote: 'Progress' });
  assert.equal(revised.academicSummary, 'Improved');
  assert.equal(revised.attendanceSummary, 'Present');
  await f.models['teacher-assignment'].create({ schoolId: f.school._id, classId: f.cls._id, academicYearId: f.year._id, subjectId: f.subject._id, teacherId: f.otherTeacher._id });
  await rejects(() => s.update(f.otherTeacher, row._id, payload), 403);
  assert.equal((await s.list(f.teacher, { classId: f.cls._id, studentId: f.student._id, periodType: 'MONTH', periodKey: '2026-12' })).length, 1);
  await s.publish(f.teacher, row._id);
  await rejects(() => s.update(f.teacher, row._id, payload), 409);
});

test('class activities reject dates outside the year and non-homeroom ownership; meeting cancellation persists', async () => {
  const s = f.services['class-life'];
  const payload = { classId: f.cls._id, academicYearId: f.year._id, scheduledAt: '2026-12-20', title: 'Class review' };
  await rejects(() => s.createActivity(f.teacher, { ...payload, scheduledAt: '2099-01-01' }), 400);
  const other = await f.user('otherhomeroom', 'HOMEROOM_TEACHER');
  await f.models['teacher-assignment'].create({ schoolId: f.school._id, classId: f.cls._id, academicYearId: f.year._id, subjectId: f.subject._id, teacherId: other._id });
  await rejects(() => s.createActivity(other, payload), 403);
  await rejects(() => f.services['admin-extra'].upsertConduct(other, { ...payload, studentId: f.student._id, rating: 'TOT' }), 403);
  const meeting = await s.createMeeting(f.teacher, payload);
  assert.equal((await s.cancelMeeting(f.teacher, meeting._id)).status, 'CANCELLED');
  assert.equal((await s.listMeetings(f.parent)).length, 0);
  await rejects(() => s.cancelMeeting(f.teacher, meeting._id), 409);
});

test('appointment survey reads are restricted by parent and assigned teacher and cancellation is final', async () => {
  const s = f.services.appointment;
  await rejects(() => s.createAppointment(f.parent), 400);
  const row = await s.createAppointment(f.parent, { studentId: f.student._id, teacherId: f.teacher._id, scheduledAt: '2099-01-01', reason: 'Review', durationMinutes: 30 });
  await rejects(() => s.reviewAppointment(f.teacher, row._id), 400);
  await s.reviewAppointment(f.teacher, row._id, { status: 'COMPLETED', meetingUrl: 'https://meet.example.test/review' });
  await rejects(() => s.submitSurvey(f.parent, row._id), 400);
  await s.submitSurvey(f.parent, row._id, { rating: 4, comment: 'Useful' });
  assert.equal((await s.listSurveys(f.teacher)).length, 1);
  assert.equal((await s.listSurveys(f.otherTeacher)).length, 0);
  assert.equal((await s.listSurveys(f.parent)).length, 1);
  assert.equal((await s.listSurveys(f.admin)).length, 1);
  const next = await s.createAppointment(f.parent, { studentId: f.student._id, teacherId: f.teacher._id, scheduledAt: '2099-01-02', reason: 'Follow up' });
  assert.equal((await s.cancelAppointment(f.parent, next._id)).status, 'CANCELLED');
  assert.equal((await s.listAppointments(f.admin, { status: 'cancelled' })).length, 1);
  await rejects(() => s.cancelAppointment(f.parent, next._id), 409);
  await rejects(() => s.cancelAppointment(f.parent, id()), 404);
});

test('student leave validates dates and parent links while homeroom review remains class-specific', async () => {
  const s = f.services.leave;
  const payload = { type: 'STUDENT_ABSENCE', reason: 'Health', fromDate: '2026-12-20', toDate: '2026-12-21' };
  await rejects(() => s.createLeave(f.student, { ...payload, fromDate: 'invalid' }), 400);
  await rejects(() => s.createLeave(f.parent, payload), 400);
  await rejects(() => s.createLeave(f.parent, { ...payload, studentId: f.peer._id }), 403);
  await rejects(() => s.createLeave({ ...f.parent.toObject(), parentOf: [f.foreignStudent._id] }, { ...payload, studentId: f.foreignStudent._id }), 403);
  const row = await s.createLeave(f.student, payload);
  assert.equal((await s.listLeaves(f.teacher, { status: 'PENDING' })).length, 1);
  await rejects(() => s.reviewLeave(f.teacher, row._id, { status: 'INVALID' }), 400);
  await rejects(() => s.reviewLeave(f.student, row._id, { status: 'APPROVED' }), 403);
  assert.equal((await s.reviewLeave(f.teacher, row._id, { status: 'APPROVED' })).status, 'APPROVED');
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const teacherLeave = await s.createLeave(f.teacher, { ...payload, type: 'TEACHER_ABSENCE', fromDate: tomorrow, toDate: tomorrow });
  await rejects(() => s.reviewLeave(f.teacher, teacherLeave._id, { status: 'APPROVED' }), 403);
  const otherClass = await f.models.class.create({ schoolId: f.school._id, academicYearId: f.year._id, name: '10C', gradeLevel: 10, homeroomTeacherId: f.otherTeacher._id });
  const pupil = await f.user('otherclasspupil', 'STUDENT', { classId: otherClass._id });
  const outside = await s.createLeave(pupil, payload);
  await rejects(() => s.reviewLeave(f.teacher, outside._id, { status: 'APPROVED' }), 403);
});

test('fresh grade creation computes weighted scores and cluster-scoped callers cannot append school grades', async () => {
  const s = f.services.grade;
  const payload = { studentId: f.student._id, classId: f.cls._id, academicYearId: f.year._id, subjectId: f.subject._id, semester: 1, scores: [{ type: 'ORAL', score: 7, weight: 1 }] };
  await rejects(() => s.upsertGrade(f.teacher, { ...payload, scores: [] }), 400);
  const grade = await s.upsertGrade(f.teacher, payload);
  assert.equal(grade.average, 7);
  assert.equal(grade.classification, 'Khá');
  assert.equal(await f.models.grade.countDocuments(), 1);
  await rejects(() => s.addScore(f.clusterAdmin, grade._id, { type: 'MIDTERM', score: 8, weight: 2 }), 403);
  await rejects(() => f.services.academic.updateClass(f.clusterAdmin, f.cls._id, { name: 'Denied' }), 403);
  await rejects(() => f.services.academic.deleteClass(f.clusterAdmin, f.cls._id), 403);
});

test('fee statuses reflect the balance and due date and rejected foreign payments leave balances unchanged', async () => {
  const s = f.services.fee;
  const make = (title, dueDate) => s.createInvoice(f.admin, { title, studentId: f.student._id, academicYearId: f.year._id, amount: 100, dueDate });
  const unpaid = await make('Unpaid', '2099-01-01');
  const partial = await make('Partial', '2099-01-01');
  const paid = await make('Paid', '2099-01-01');
  await s.recordPayment(f.admin, { invoiceId: partial._id, amount: 20, method: 'CASH' });
  await s.recordPayment(f.admin, { invoiceId: paid._id, amount: 100, method: 'TRANSFER' });
  assert.deepEqual((await s.listInvoices(f.admin, { status: 'UNPAID' })).map(row => row.title), ['Unpaid']);
  assert.deepEqual((await s.listInvoices(f.admin, { status: 'PARTIAL' })).map(row => row.title), ['Partial']);
  assert.deepEqual((await s.listInvoices(f.admin, { status: 'PAID' })).map(row => row.title), ['Paid']);
  await rejects(() => s.listInvoices(f.admin, { status: 'INVALID' }), 400);
  await rejects(() => s.recordPayment({ ...f.admin.toObject(), schoolId: f.foreignSchool._id }, { invoiceId: unpaid._id, amount: 20, method: 'CASH' }), 403);
  assert.equal((await f.models['fee-invoice'].findById(unpaid._id)).paidAmount, 0);
  await rejects(() => f.services.cross.sendMessage(f.teacher, {}), 400);
});
