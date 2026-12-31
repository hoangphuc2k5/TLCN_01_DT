const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose'); const jwt = require('jsonwebtoken');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
Object.assign(process.env, { NODE_ENV: 'test', JWT_SECRET: 'fees-payroll-test' });
const app = require("../../app"); const cache = require("../../config/container").services["role-permission-cache"];
const { ROLE_PERMISSIONS } = require("../../config/constants/permissions.config"); const { defaultRolePermissions } = require('../../config/constants/default-role-permissions.config'); const { DEFAULT_ROLE_LEVELS } = require("../../config/constants/permission-catalog.config");
const Role = require("../../models/admin/role.model"); const School = require("../../models/admin/school.model"); const Year = require("../../models/admin/academic-year.model");
const User = require("../../models/admin/user.model"); const FeeInvoice = require("../../models/finance/fee-invoice.model"); const Notification = require("../../models/common/communication/notification.model"); const PayrollRecord = require("../../models/finance/payroll-record.model");
const XLSX = require('xlsx'); const { exportFeesExcel } = require("../../config/container").services["cross"];
let mongo; let server; let origin; let school; let year; let student; let accountant; let approver; let invoice;
const request = async (method, route, actor, body) => { const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ _id: actor._id }, process.env.JWT_SECRET)}` }; const response = await fetch(`${origin}/v1/api${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: response.status, data: await response.json() }; };
before(async () => { mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } }); await mongoose.connect(mongo.getUri()); await Role.create(Object.keys(ROLE_PERMISSIONS).map(code => ({ code, name: code, level: DEFAULT_ROLE_LEVELS[code], permissions: defaultRolePermissions(code) }))); await cache.reload(); school = await School.create({ name: 'Fees Payroll', code: 'FPR', subdomain: 'fpr' }); year = await Year.create({ schoolId: school._id, name: '2026', startDate: '2026-01-01', endDate: '2026-12-31' }); accountant = await User.create({ name: 'Accountant', email: 'accountant@fpr.invalid', role: 'ACCOUNTANT', schoolId: school._id }); approver = await User.create({ name: 'Approver', email: 'approver@fpr.invalid', role: 'SCHOOL_ADMIN', schoolId: school._id }); student = await User.create({ name: 'Student', email: 'student@fpr.invalid', role: 'STUDENT', schoolId: school._id }); await User.create({ name: 'Parent', email: 'parent@fpr.invalid', role: 'PARENT', schoolId: school._id, parentOf: [student._id] }); invoice = await FeeInvoice.create({ schoolId: school._id, studentId: student._id, academicYearId: year._id, title: 'Uniform fee', category: 'OTHER', description: 'Uniform and activity package', amount: 700000, dueDate: new Date(Date.now() - 86400000) }); server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); origin = `http://127.0.0.1:${server.address().port}`; });
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); if (mongo) await mongo.stop(); });

test('lists detailed other fees and sends idempotent debt reminders to student and parent', async () => { const debtors = await request('GET', '/fees/debtors', accountant); assert.equal(debtors.status, 200); assert.equal(debtors.data.data[0].category, 'OTHER'); assert.equal(debtors.data.data[0].outstanding, 700000); const first = await request('POST', '/fees/reminders/run', accountant, { minDaysOverdue: 1 }); assert.equal(first.status, 200); assert.equal(first.data.data.notifications, 2); assert.equal(await Notification.countDocuments({ type: 'FEE_REMINDER' }), 2); const second = await request('POST', '/fees/reminders/run', accountant, { minDaysOverdue: 1 }); assert.equal(second.status, 200); assert.equal(second.data.data.notifications, 0); assert.equal(await Notification.countDocuments({ type: 'FEE_REMINDER' }), 2); assert.equal((await FeeInvoice.findById(invoice._id)).status, 'OVERDUE'); });

test('classifies partially paid past-due invoices as overdue in lists and accountant dashboard', async () => {
  const partial = await FeeInvoice.create({
    schoolId: school._id,
    studentId: student._id,
    academicYearId: year._id,
    title: 'Past-due partial invoice',
    amount: 500000,
    paidAmount: 150000,
    dueDate: new Date(Date.now() - 86400000),
    status: 'PARTIAL',
  });

  const overdue = await request('GET', '/fees?status=OVERDUE', accountant);
  assert.equal(overdue.status, 200);
  const row = overdue.data.data.find(item => item._id === String(partial._id));
  assert.equal(row?.status, 'OVERDUE');
  assert.equal(overdue.data.data.some(item => item._id === String(partial._id) && item.status === 'PARTIAL'), false);

  const dashboard = await request('GET', '/dashboard', accountant);
  assert.equal(dashboard.status, 200);
  const expectedOverdue = await FeeInvoice.countDocuments({
    schoolId: school._id,
    dueDate: { $lt: new Date() },
    $expr: { $lt: [{ $ifNull: ['$paidAmount', 0] }, '$amount'] },
  });
  assert.equal(dashboard.data.data.stats.find(item => item.key === 'overdue').value, expectedOverdue);
});

test('creates a server-calculated multi-item invoice and allocates partial payment by item', async () => {
  const created = await request('POST', '/fees', accountant, {
    studentId: student._id, academicYearId: year._id, title: 'September fees', amount: 1,
    dueDate: '2026-09-30', lineItems: [
      { code: 'HP09', name: 'Tuition September', category: 'TUITION', quantity: 2, unitAmount: 100000 },
      { code: 'BT09', name: 'Boarding September', category: 'BOARDING', quantity: 1, unitAmount: 50000 },
    ],
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.data.amount, 250000);
  assert.deepEqual(created.data.data.lineItems.map(item => item.amount), [200000, 50000]);
  assert.ok(created.data.data.lineItems.every(item => item.status === 'UNPAID'));

  const paid = await request('POST', '/payments', accountant, { invoiceId: created.data.data._id, amount: 220000, method: 'CASH' });
  assert.equal(paid.status, 200);
  const stored = await FeeInvoice.findById(created.data.data._id);
  assert.equal(stored.paidAmount, 220000);
  assert.deepEqual(stored.lineItems.map(item => item.paidAmount), [200000, 20000]);

  const listed = await request('GET', '/fees', accountant);
  const row = listed.data.data.find(item => item._id === created.data.data._id);
  assert.deepEqual(row.lineItems.map(item => item.status), ['PAID', 'PARTIAL']);
  assert.deepEqual(row.lineItems.map(item => item.outstanding), [0, 30000]);

  const workbook = XLSX.read(await exportFeesExcel(accountant), { type: 'buffer' });
  const exported = XLSX.utils.sheet_to_json(workbook.Sheets.HocPhi);
  const exportedItems = exported.filter(item => item.HoaDon === 'September fees');
  assert.deepEqual(exportedItems.map(item => item.MaKhoan), ['HP09', 'BT09']);
  assert.deepEqual(exportedItems.map(item => item.DaThuTheoKhoan), [200000, 20000]);

  const invalid = await request('POST', '/fees', accountant, {
    studentId: student._id, academicYearId: year._id, title: 'Invalid', dueDate: '2026-09-30',
    lineItems: [{ name: '', quantity: 1, unitAmount: 1000 }],
  });
  assert.equal(invalid.status, 400);
});

test('pages more than 200 scoped invoices and agrees with dashboard counts for overdue debt', async () => {
  const campus = await School.create({ name: 'Invoice Pagination', code: 'FPP', subdomain: 'fpp' });
  const academicYear = await Year.create({ schoolId: campus._id, name: '2026', startDate: '2026-01-01', endDate: '2026-12-31' });
  const account = (name, role, extra = {}) => User.create({
    name, role, email: `${name}@fpp.invalid`, schoolId: campus._id, ...extra,
  });
  const [payer, peer, clerk, principal] = await Promise.all([
    account('payer', 'STUDENT'), account('peer', 'STUDENT'),
    account('clerk', 'ACCOUNTANT'), account('principal', 'SCHOOL_ADMIN'),
  ]);
  const guardian = await account('guardian', 'PARENT', { parentOf: [payer._id] });
  const past = new Date(Date.now() - 86400000);
  const future = new Date(Date.now() + 86400000);
  const base = {
    schoolId: campus._id, academicYearId: academicYear._id, amount: 100,
    dueDate: past, createdAt: past, paidAmount: 10, status: 'PARTIAL',
  };
  const overdueRows = await FeeInvoice.insertMany(Array.from({ length: 202 }, (_, index) => ({
    ...base, studentId: index === 0 ? payer._id : peer._id, title: `Overdue ${index}`,
  })));
  await FeeInvoice.insertMany([
    { ...base, studentId: payer._id, title: 'Paid past invoice', paidAmount: 100 },
    { ...base, studentId: payer._id, title: 'Future invoice', dueDate: future, paidAmount: 0, status: 'OVERDUE' },
  ]);

  const pages = [];
  for (const page of [1, 2, 3]) {
    const response = await request('GET', `/fees?status=OVERDUE&page=${page}&limit=100`, clerk);
    assert.equal(response.status, 200);
    const { rows, total } = response.data.data;
    assert.deepEqual({ total, page: response.data.data.page, limit: response.data.data.limit }, { total: 202, page, limit: 100 });
    assert.equal(rows.length, page === 3 ? 2 : 100);
    assert.ok(rows.every(row => row.status === 'OVERDUE'));
    pages.push(...rows.map(row => row._id));
  }
  assert.deepEqual(pages, overdueRows.map(row => String(row._id)).sort().reverse());
  const last = await request('GET', '/fees?status=OVERDUE&page=999&limit=200', clerk);
  assert.equal(last.data.data.page, 3);
  assert.equal(last.data.data.limit, 100);
  const unfiltered = await request('GET', '/fees?page=21&limit=10', clerk);
  assert.equal(unfiltered.data.data.total, 204);
  assert.equal(unfiltered.data.data.rows.length, 4);
  for (const query of ['page=0', 'limit=1.5', 'page=1&page=2']) {
    assert.equal((await request('GET', `/fees?${query}`, clerk)).status, 400);
  }

  for (const [actor, count, total] of [[clerk, 202, 204], [principal, 202, 204], [payer, 1, 3], [guardian, 1, 3]]) {
    const { data: { data: dashboard } } = await request('GET', '/dashboard', actor);
    const { fees } = dashboard.analytics;
    assert.equal(fees.invoiceCount, total);
    assert.equal(fees.statuses.find(row => row.status === 'OVERDUE').count, count);
    assert.equal(fees.statuses.find(row => row.status === 'UNPAID').count, 1);
  }
  for (const actor of [payer, guardian]) {
    const personal = await request('GET', '/fees?status=OVERDUE&page=1', actor);
    assert.equal(personal.data.data.total, 1);
    assert.equal(personal.data.data.rows[0]._id, String(overdueRows[0]._id));
    const foreign = await request('GET', `/fees?studentId=${peer._id}&page=1`, actor);
    assert.deepEqual(foreign.data.data, { rows: [], total: 0, page: 1, limit: 10 });
  }
});

test('payroll requires a second person to approve and validates tenant and amounts', async () => { const created = await request('POST', '/payroll', accountant, { employeeId: accountant._id, period: '2026-09', baseSalary: 15000000, allowances: 1000000, deductions: 500000, note: 'Monthly payroll' }); assert.equal(created.status, 201); assert.equal(created.data.data.netAmount, 15500000); const id = created.data.data._id; assert.equal((await request('POST', '/payroll', accountant, { employeeId: accountant._id, period: '2026-10', baseSalary: 10, status: 'APPROVED' })).status, 400); assert.equal((await request('PATCH', `/payroll/${id}/status`, accountant, { status: 'PAID' })).status, 409); assert.equal((await request('PATCH', `/payroll/${id}/status`, accountant, { status: 'APPROVED' })).status, 403); assert.equal((await request('PATCH', `/payroll/${id}/status`, approver, { status: 'APPROVED' })).status, 200); assert.equal((await request('PATCH', `/payroll/${id}/status`, approver, { status: 'PAID' })).status, 403); assert.equal((await request('PATCH', `/payroll/${id}/status`, accountant, { status: 'PAID' })).status, 200); assert.equal((await PayrollRecord.findById(id)).status, 'PAID'); assert.equal((await request('POST', '/payroll', accountant, { employeeId: student._id, period: '2026-11', baseSalary: 1 })).status, 400); assert.equal((await request('POST', '/payroll', accountant, { employeeId: accountant._id, period: '2026-12', baseSalary: 10, deductions: 20 })).status, 400); });
