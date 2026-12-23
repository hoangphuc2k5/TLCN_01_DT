const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const XLSX = require('xlsx');
const f = require('./fixtures/business-fixture')();
const id = () => new Types.ObjectId();
const rejects = (operation, status) => assert.rejects(operation, error => error.statusCode === status);

test('material creation validates references and deletion distinguishes owner and other teachers', async () => {
  const s = f.services.resource;
  await rejects(() => s.createMaterial(f.teacher, {}), 400);
  const material = await s.createMaterial(f.teacher, { title: 'Reference', classId: f.cls._id, subjectId: f.subject._id, academicYearId: f.year._id, fileUrl: 'https://example.test/reference', topic: 'Algebra', description: 'Notes' });
  assert.equal(material.isShared, true);
  assert.equal((await s.listMaterials(f.student, { classId: f.cls._id, subjectId: f.subject._id })).length, 1);
  await s.createMaterial(f.teacher, { title: 'Private notes', isShared: false });
  assert.equal((await s.listMaterials(f.student)).length, 1);
  assert.equal((await s.listMaterials(f.otherTeacher)).length, 1);
  await rejects(() => s.deleteMaterial(f.otherTeacher, material._id), 403);
  assert.equal(await s.deleteMaterial(f.teacher, material._id), true);
  assert.equal(await f.models['learning-material'].findById(material._id), null);
});

test('library lifecycle updates stock once and limits student/parent loan reads', async () => {
  const s = f.services.resource;
  await rejects(() => s.createBook(f.admin, {}), 400);
  const book = await s.createBook(f.admin, { title: 'Mathematics', author: 'Author', isbn: 'COV-001', quantity: 2 });
  assert.equal((await s.updateBook(f.admin, book._id, { title: 'Mathematics revised', quantity: 999 })).quantity, 2);
  assert.equal((await s.listBooks(f.admin, { q: 'revised' })).length, 1);
  await rejects(() => s.borrowBook(f.admin, {}), 400);
  await rejects(() => s.borrowBook(f.admin, { bookId: book._id, borrowerId: f.student._id, dueAt: 'invalid' }), 400);
  const loan = await s.borrowBook(f.admin, { bookId: book._id, borrowerId: f.student._id, dueAt: '2027-01-01', note: 'Borrowed' });
  assert.equal((await f.models['library-book'].findById(book._id)).available, 1);
  assert.equal((await s.listLoans(f.student, { status: 'BORROWED' })).length, 1);
  assert.equal((await s.listLoans(f.parent)).length, 1);
  assert.equal((await s.listLoans(f.peer)).length, 0);
  const returned = await s.returnBook(f.admin, loan._id);
  assert.equal(returned.status, 'RETURNED');
  assert.ok(returned.returnedAt instanceof Date);
  assert.equal((await f.models['library-book'].findById(book._id)).available, 2);
  await rejects(() => s.returnBook(f.admin, loan._id), 400);
  const empty = await s.createBook(f.admin, { title: 'Unavailable', quantity: 1, available: 0 });
  await rejects(() => s.borrowBook(f.admin, { bookId: empty._id, borrowerId: f.student._id, dueAt: '2027-01-01' }), 400);
});

test('facility requests require complete input, cannot be self-approved and record return condition', async () => {
  const s = f.services.resource;
  await rejects(() => s.createFacility(f.teacher, {}), 400);
  const request = await s.createFacility(f.teacher, { itemName: 'Room A', from: '2026-01-01', to: '2026-01-02', note: 'Lesson' });
  assert.equal((await s.listFacilities(f.teacher, { status: 'PENDING' })).length, 1);
  assert.equal((await s.listFacilities(f.otherTeacher)).length, 0);
  await rejects(() => s.reviewFacility(f.teacher, request._id, { status: 'APPROVED' }), 403);
  await rejects(() => s.reviewFacility(f.admin, request._id, { status: 'INVALID' }), 400);
  await rejects(() => s.reviewFacility(f.admin, request._id, { status: 'RETURNED' }), 409);
  await s.reviewFacility(f.admin, request._id, { status: 'APPROVED', reviewNote: 'Available' });
  const returned = await s.reviewFacility(f.admin, request._id, { status: 'RETURNED', conditionOnReturn: 'Intact' });
  assert.equal(returned.conditionOnReturn, 'Intact');
  assert.ok(returned.returnedAt instanceof Date);
  await rejects(() => s.reviewFacility(f.admin, request._id, { status: 'APPROVED' }), 409);
  const future = await s.createFacility(f.teacher, { itemName: 'Future room', from: '2099-01-01', to: '2099-01-02' });
  await s.reviewFacility(f.admin, future._id, { status: 'APPROVED' });
  await rejects(() => s.reviewFacility(f.admin, future._id, { status: 'RETURNED' }), 409);
});

test('message reads are owned and calendar events enforce valid dates, ownership and tenant scope', async () => {
  const s = f.services.cross;
  const message = await s.sendMessage(f.teacher, { receiverId: f.student._id, body: 'Message', subject: 'Progress' });
  assert.equal((await s.listMessages(f.teacher, { box: 'sent' })).length, 1);
  assert.equal((await s.listMessages(f.student)).length, 1);
  assert.equal((await s.markMessageRead(f.student, message._id)).isRead, true);
  await rejects(() => s.markMessageRead(f.teacher, message._id), 403);
  await rejects(() => s.markMessageRead(f.teacher, id()), 404);
  await rejects(() => s.createEvent(f.teacher, {}), 400);
  await rejects(() => s.createEvent(f.teacher, { title: 'Bad', startAt: '2026-02-02', endAt: '2026-02-01' }), 400);
  const event = await s.createEvent(f.teacher, { title: 'Lesson', startAt: '2026-09-01', endAt: '2026-09-02', classId: f.cls._id, academicYearId: f.year._id, description: 'Review', targetRoles: ['STUDENT'] });
  assert.equal((await s.listEvents(f.student, { from: '2026-08-01', to: '2026-10-01' })).length, 1);
  await rejects(() => s.deleteEvent(f.otherTeacher, event._id), 403);
  assert.equal(await s.deleteEvent(f.teacher, event._id), true);
  assert.equal(await f.models['calendar-event'].findById(event._id), null);
  assert.deepEqual(await s.globalSearch(f.admin, 'x'), { users: [], classes: [] });
  const search = await s.globalSearch(f.admin, 'student');
  assert.deepEqual(search.users.map(row => String(row._id)), [String(f.student._id)]);
});

test('Excel exports preserve legacy invoices, grade data and personal attendance filtering', async () => {
  const s = f.services.cross;
  await f.models.grade.create({ schoolId: f.school._id, classId: f.cls._id, studentId: f.student._id, subjectId: f.subject._id, academicYearId: f.year._id, teacherId: f.teacher._id, average: 8, classification: 'Giỏi' });
  await f.models['fee-invoice'].create({ schoolId: f.school._id, academicYearId: f.year._id, studentId: f.student._id, title: 'Legacy fee', amount: 100, dueDate: '2027-01-01' });
  await f.models.attendance.create({ schoolId: f.school._id, classId: f.cls._id, teacherId: f.teacher._id, date: '2026-09-01', records: [{ studentId: f.student._id, status: 'PRESENT' }, { studentId: f.peer._id, status: 'LATE' }] });
  const rows = buffer => { const workbook = XLSX.read(buffer); return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]); };
  const grades = rows(await s.exportGradesExcel(f.admin));
  assert.equal(grades[0].HocSinh, 'student');
  assert.equal(grades[0].DiemTB, 8);
  const fees = rows(await s.exportFeesExcel(f.parent));
  assert.equal(fees[0].KhoanThu, 'Legacy fee');
  assert.equal(fees[0].SoLuong, 1);
  assert.equal(fees[0].ThanhTien, 100);
  assert.equal(rows(await s.exportAttendanceExcel(f.admin)).length, 2);
  const attendance = rows(await s.exportAttendanceExcel(f.parent));
  assert.equal(attendance.length, 1);
  assert.equal(attendance[0].HocSinh, 'student');
});

test('attendance replacement emits its final state and notification ownership survives mark-all-read', async () => {
  const s = f.services.attendance;
  await rejects(() => s.recordAttendance(f.teacher, {}), 400);
  await f.models.timetable.create({ schoolId: f.school._id, academicYearId: f.year._id, classId: f.cls._id, status: 'APPROVED', slots: [{ dayOfWeek: 2, period: 1, teacherId: f.teacher._id, subjectId: f.subject._id }] });
  const input = { classId: f.cls._id, subjectId: f.subject._id, date: '2026-09-01', period: 1, records: [{ studentId: f.student._id, status: 'PRESENT' }] };
  await rejects(() => s.recordAttendance(f.teacher, { ...input, date: 'invalid' }), 400);
  await rejects(() => s.recordAttendance(f.teacher, { ...input, records: [input.records[0], input.records[0]] }), 400);
  const first = await s.recordAttendance(f.teacher, input);
  const second = await s.recordAttendance(f.teacher, { ...input, records: [{ studentId: f.student._id, status: 'LATE', note: 'Traffic' }] });
  assert.equal(String(first._id), String(second._id));
  assert.equal(second.records[0].status, 'LATE');
  assert.equal(await f.models.attendance.countDocuments(), 1);
  assert.equal((await s.listAttendance(f.admin, { date: '2026-09-01' })).length, 1);
  await rejects(() => s.listAttendance(f.admin, { date: 'invalid' }), 400);
  const notifications = f.services.dashboard;
  const own = await f.models.notification.create({ userId: f.student._id, schoolId: f.school._id, title: 'Own', message: 'Read me' });
  const foreign = await f.models.notification.create({ userId: f.peer._id, schoolId: f.school._id, title: 'Peer', message: 'Private' });
  await rejects(() => notifications.markRead(f.student, foreign._id), 403);
  assert.equal((await notifications.markRead(f.student, own._id)).isRead, true);
  assert.equal(await notifications.markAllRead(f.student), true);
  assert.equal((await f.models.notification.findById(foreign._id)).isRead, false);
});
