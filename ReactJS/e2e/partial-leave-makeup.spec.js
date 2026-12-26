import { test, expect } from '@playwright/test';
import axe from 'axe-core';

test.use({ timezoneId: 'Asia/Ho_Chi_Minh' });
const password = 'PartialDemo@Test123456!';
let headers, teacherHeaders, tableA, teacherAccount, classA, classB, roomA, roomB, busyRoom;

function futureMonday(weeksAhead = 0) {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  const days = (8 - date.getUTCDay()) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + days + weeksAhead * 7);
  return date.toISOString().slice(0, 10);
}
function addDays(dateString, count) {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
function formatShortDate(dateString) {
  const [, month, day] = dateString.split('-');
  return `${day}/${month}`;
}
function formatFullDate(dateString) {
  const [year, month, day] = dateString.split('-');
  return `${day}/${month}/${year}`;
}

test.beforeAll(async ({ request }, testInfo) => {
  const suffix = `${testInfo.workerIndex}-${Date.now().toString(36)}`;
  teacherAccount = `partial-teacher-${suffix}`;
  classA = `QA Partial A ${suffix}`;
  classB = `QA Partial B ${suffix}`;
  roomA = `Partial A ${suffix}`;
  roomB = `Partial B ${suffix}`;
  busyRoom = `Busy Room ${suffix}`;
  const login = await request.post('/v1/api/auth/login', { data: { email: 'admin0@test.invalid', password: 'Phase0@Test123' } });
  headers = { Authorization: `Bearer ${(await login.json()).data.access_token}` };
  const call = async (path, data, status = 201) => {
    const response = await request.post(`/v1/api${path}`, { headers, data });
    const result = await response.json();
    expect(response.status(), result.EM).toBe(status);
    return result.data;
  };
  const classes = (await (await request.get('/v1/api/classes', { headers })).json()).data;
  const year = classes.find(c => c.name === 'QA Class 0').academicYearId._id;
  const teacher = await call('/users', { name: 'GV nghỉ theo tiết DEMO', email: `${teacherAccount}@test.invalid`, password, role: 'SUBJECT_TEACHER' });
  const busyTeacher = await call('/users', { name: 'GV lịch bận DEMO', email: `partial-busy-${suffix}@test.invalid`, password, role: 'SUBJECT_TEACHER' });
  const subject = await call('/subjects', { name: 'QA Partial Subject', code: `PARTIAL_QA_${suffix}`, gradeLevels: [10] });
  const a = await call('/classes', { name: classA, gradeLevel: 10, academicYearId: year });
  const b = await call('/classes', { name: classB, gradeLevel: 10, academicYearId: year });
  for (const cls of [a, b]) for (const teacherId of [teacher._id, busyTeacher._id]) {
    await call('/assignments', { teacherId, classId: cls._id, subjectId: subject._id, academicYearId: year });
  }
  const slot = (dayOfWeek, period, teacherId, room) => ({ dayOfWeek, period, teacherId, subjectId: subject._id, room });
  for (const [cls, slots] of [[a, [slot(1, 1, teacher._id, roomA), slot(1, 2, teacher._id, roomA), slot(2, 5, busyTeacher._id, roomA)]],
    [b, [slot(1, 3, teacher._id, roomB), slot(2, 4, teacher._id, roomB), slot(2, 6, busyTeacher._id, busyRoom)]]]) {
    const table = await call('/timetables', { classId: cls._id, academicYearId: year, slots }, 200);
    expect((await request.patch(`/v1/api/timetables/${table._id}/approve`, { headers, data: {} })).status()).toBe(200);
    if (cls === a) tableA = table._id;
  }
  const teacherLogin = await request.post('/v1/api/auth/login', { data: { email: `${teacherAccount}@test.invalid`, password } });
  teacherHeaders = { Authorization: `Bearer ${(await teacherLogin.json()).data.access_token}` };
});

async function login(page, date, path = '/leave') {
  await page.clock.setFixedTime(new Date(`${date}T01:00:00Z`));
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${teacherAccount}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(path);
}
async function choose(page, label, text) {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  const control = page.getByRole('dialog').getByLabel(label, { exact: true });
  await expect(control).toBeEnabled();
  await control.locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await expect(page.locator('.ant-select-dropdown:visible')).toBeVisible();
  if (label === 'Phòng dạy bù') await control.fill(text);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: text }).click();
  await page.getByRole('dialog').getByLabel('Lý do', { exact: true }).click();
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}
async function scheduleDate(page, label, date) {
  const loaded = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/v1/api/timetables/schedule' && url.searchParams.get('fromDate') === date;
  });
  await page.getByRole('dialog').getByLabel(label, { exact: true }).fill(date);
  expect((await loaded).status()).toBe(200);
}
async function openMakeup(page, source, date) {
  await page.getByRole('button', { name: 'Gửi đơn', exact: true }).click();
  await choose(page, 'Loại đơn', 'Đề xuất dạy bù');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Lý do', { exact: true }).fill('Bù tiết đã nghỉ DEMO');
  await scheduleDate(page, 'Ngày nghỉ cần dạy bù', source);
  await choose(page, 'Tiết nghỉ', `${classA} · Tiết 2 · QA Partial Subject`);
  await dialog.getByLabel('Ngày dạy bù', { exact: true }).fill(date);
  await choose(page, 'Phòng dạy bù', busyRoom);
  return dialog;
}

test('teacher requests absence and makeup from the original timetable slot', async ({ page, request }) => {
  test.setTimeout(60000);
  const monday = futureMonday(0);
  const tuesday = addDays(monday, 1);
  const sunday = addDays(monday, 6);
  const shortLabel = `${formatShortDate(monday)} – ${formatShortDate(sunday)}`;
  const fullMonday = formatFullDate(monday);
  await page.setViewportSize({ width: 360, height: 1000 });
  await login(page, monday, '/timetable');
  const scheduleLoaded = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/v1/api/timetables/schedule'
      && url.searchParams.get('fromDate') === monday
      && url.searchParams.get('toDate') === sunday;
  });
  await page.getByLabel('Lịch từ ngày', { exact: true }).fill(monday);
  await page.getByLabel('Lịch đến ngày', { exact: true }).fill(sunday);
  await page.getByRole('button', { name: 'Xem lịch', exact: true }).click();
  expect((await scheduleLoaded).status()).toBe(200);
  const grid = page.getByRole('table', { name: `Bảng thời khóa biểu ${shortLabel}` });
  const source = grid.locator('[data-slot="1:2"]');
  const absenceButton = source.getByRole('button', { name: /Xin nghỉ tiết 2/ });
  const subject = source.getByText('QA Partial Subject', { exact: true });
  await expect(subject).toBeVisible();
  await expect(absenceButton).toHaveCSS('color', 'rgb(160, 19, 27)');
  const buttonBounds = await absenceButton.boundingBox();
  const subjectBounds = await subject.boundingBox();
  expect(buttonBounds.y + buttonBounds.height).toBeLessThanOrEqual(subjectBounds.y);
  expect(buttonBounds.x + buttonBounds.width).toBeGreaterThanOrEqual(subjectBounds.x + subjectBounds.width - 1);
  await page.setViewportSize({ width: 1680, height: 1000 });
  await expect.poll(async () => source.evaluate((cell) => {
    const button = cell.querySelector('button.timetable-absence-action');
    const heading = cell.querySelector('.timetable-lesson-heading strong');
    if (!button || !heading) return null;
    const wideButton = button.getBoundingClientRect();
    const wideSubject = heading.getBoundingClientRect();
    return Math.abs(wideButton.y - wideSubject.y) <= 2 && wideButton.x > wideSubject.x + wideSubject.width;
  })).toBe(true);
  await page.setViewportSize({ width: 360, height: 1000 });
  await absenceButton.click();
  let dialog = page.getByRole('dialog', { name: 'Xin nghỉ tiết dạy' });
  await expect(dialog).toContainText(`Tiết 2 ngày ${fullMonday} · ${classA}`);
  await dialog.getByLabel('Lý do').fill('Xin nghỉ trực tiếp từ TKB');
  const requestAbsence = page.waitForResponse(r => r.url().endsWith('/leave-requests') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Gửi đơn', exact: true }).click();
  const absence = await requestAbsence;
  expect(absence.status()).toBe(201);
  expect(absence.request().postDataJSON()).toMatchObject({ type: 'TEACHER_ABSENCE', absenceScope: 'PERIODS', fromDate: monday, toDate: monday, absenceSlots: [{ timetableId: tableA, date: monday, period: 2 }] });
  await expect(dialog).toBeHidden();
  await expect(source.getByRole('button', { name: /Đề xuất dạy bù/ })).toHaveCount(0);
  const absenceId = (await absence.json()).data._id;
  expect((await request.patch(`/v1/api/leave-requests/${absenceId}/review`, { headers, data: { status: 'APPROVED' } })).status()).toBe(200);
  await page.getByRole('button', { name: 'Xem lịch', exact: true }).click();
  await source.getByRole('button', { name: /Đề xuất dạy bù cho tiết 2/ }).click();
  dialog = page.getByRole('dialog', { name: 'Đề xuất dạy bù' });
  await expect(dialog).toContainText(`Tiết 2 ngày ${fullMonday} · ${classA}`);
  await expect(dialog.getByLabel('Tiết nghỉ', { exact: true })).toHaveCount(0);
  await dialog.getByLabel('Lý do').fill('Dạy bù trực tiếp từ TKB');
  await dialog.getByLabel('Ngày dạy bù', { exact: true }).fill(tuesday);
  await choose(page, 'Tiết dạy bù', 'Tiết 7 · Trống');
  const requestMakeup = page.waitForResponse(r => r.url().endsWith('/leave-requests') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Gửi đơn', exact: true }).click();
  const makeup = await requestMakeup;
  expect(makeup.status()).toBe(201);
  expect(makeup.request().postDataJSON()).toMatchObject({ type: 'MAKEUP_CLASS', makeup: { absenceId, timetableId: tableA, originalDate: monday, originalPeriod: 2, date: tuesday, period: 7 } });
  await expect(dialog).toBeHidden();
  const makeupId = (await makeup.json()).data._id;
  expect((await request.patch(`/v1/api/leave-requests/${makeupId}/review`, { headers, data: { status: 'APPROVED' } })).status()).toBe(200);
  await page.getByRole('button', { name: 'Xem lịch', exact: true }).click();
  const scheduled = grid.locator('[data-slot="2:7"]');
  await expect(scheduled).toContainText('Dạy bù');
  await expect(source).toContainText(`Đã xếp bù ngày ${formatShortDate(tuesday)} · tiết 7`);
  await expect(source.getByRole('button', { name: /Đề xuất dạy bù/ })).toHaveCount(0);
  const change = scheduled.getByRole('button', { name: /Đề xuất đổi lịch dạy bù/ });
  await change.click();
  dialog = page.getByRole('dialog', { name: 'Đề xuất đổi lịch dạy bù' });
  await expect(dialog.getByLabel('Ngày dạy bù')).toHaveValue(tuesday);
  await dialog.getByLabel('Lý do').fill('Đổi tiết dạy bù');
  await choose(page, 'Tiết dạy bù', 'Tiết 8 · Trống');
  const changed = page.waitForResponse(r => r.url().endsWith(`/leave-requests/${makeupId}/reschedule-makeup`));
  await dialog.getByRole('button', { name: 'Gửi đơn', exact: true }).click();
  const response = await changed;
  expect(response.status()).toBe(201);
  await expect(scheduled).toContainText('Đang chờ duyệt đổi lịch');
  await expect(change).toHaveCount(0);
  const changeId = (await response.json()).data._id;
  expect((await request.patch(`/v1/api/leave-requests/${changeId}/review`, { headers, data: { status: 'APPROVED' } })).status()).toBe(200);
  await page.getByRole('button', { name: 'Xem lịch', exact: true }).click();
  await expect(grid.locator('[data-slot="2:8"]')).toContainText('Đổi lịch bù');
  await expect(scheduled).not.toContainText('Dạy bù');
  await expect(source).toContainText(`Đã xếp bù ngày ${formatShortDate(tuesday)} · tiết 8`);
  await expect(grid.locator('[data-slot="1:1"]')).not.toContainText('Nghỉ dạy');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(361);
});

for (const [index, width] of [360, 768, 1280].entries()) {
  test(`partial leave and available makeup selection persist correctly at ${width}px`, async ({ page, request }) => {
    test.setTimeout(90000);
    const source = futureMonday(index + 1);
    const destination = addDays(source, 1);
    await page.setViewportSize({ width, height: 1000 });
    await login(page, source);
    await page.getByRole('button', { name: 'Gửi đơn', exact: true }).click();
    await choose(page, 'Phạm vi nghỉ', 'Theo tiết dạy');
    let dialog = page.getByRole('dialog');
    await dialog.getByLabel('Lý do', { exact: true }).fill(`Nghỉ hai tiết DEMO ${width}`);
    await scheduleDate(page, 'Ngày nghỉ', source);
    await choose(page, 'Tiết muốn nghỉ', `Tiết 2 · ${classA} · QA Partial Subject`);
    await choose(page, 'Tiết muốn nghỉ', `Tiết 3 · ${classB} · QA Partial Subject`);
    await page.addScriptTag({ content: axe.source });
    const absenceViolations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })));
    expect(absenceViolations).toEqual([]);
    await page.screenshot({ path: `test-results/partial-absence-${width}.png`, fullPage: true });
    const sent = page.waitForResponse(r => r.url().endsWith('/leave-requests') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    const absenceResponse = await sent;
    expect(absenceResponse.status()).toBe(201);
    const absence = (await absenceResponse.json()).data;
    expect(absence.absenceScope).toBe('PERIODS'); expect(absence.absenceSlots).toHaveLength(2);
    await expect(dialog).toBeHidden();
    expect((await request.patch(`/v1/api/leave-requests/${absence._id}/review`, { headers, data: { status: 'APPROVED' } })).status()).toBe(200);
    const calendar = (await (await request.get(`/v1/api/timetables/schedule?fromDate=${source}&toDate=${source}`, { headers: teacherHeaders })).json()).data;
    expect(calendar.map(s => [s.period, s.kind])).toEqual([[1, 'REGULAR'], [2, 'CANCELLED'], [3, 'CANCELLED']]);
    dialog = await openMakeup(page, source, destination);
    await expect(dialog.getByText('7/10 tiết còn trống theo lịch đã duyệt', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Tiết 4: Giáo viên đã có lịch dạy.', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Tiết 5: Lớp đã có lịch học.', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Tiết 6: Phòng đã được sử dụng.', { exact: true })).toBeVisible();
    await dialog.getByLabel('Tiết dạy bù', { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
    await expect(page.locator('.ant-select-dropdown:visible .ant-select-item-option-disabled')).toHaveCount(3);
    await page.keyboard.press('Escape');
    await choose(page, 'Tiết dạy bù', 'Tiết 7 · Trống');
    await choose(page, 'Phòng dạy bù', roomB);
    await expect(dialog.getByText('8/10 tiết còn trống theo lịch đã duyệt', { exact: true })).toBeVisible();
    await expect(dialog.getByLabel('Tiết dạy bù', { exact: true })).toHaveValue('');
    await choose(page, 'Phòng dạy bù', busyRoom);
    await expect(dialog.getByText('7/10 tiết còn trống theo lịch đã duyệt', { exact: true })).toBeVisible();
    await choose(page, 'Tiết dạy bù', 'Tiết 7 · Trống');
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })));
    expect(violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/partial-makeup-${width}.png`, fullPage: true });
    const submitted = page.waitForResponse(r => r.url().endsWith('/leave-requests') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    const response = await submitted; expect(response.status()).toBe(201);
    const proposal = (await response.json()).data;
    expect(proposal.makeup.period).toBe(7);
    await expect(dialog).toBeHidden();
    expect((await request.patch(`/v1/api/leave-requests/${proposal._id}/review`, { headers, data: { status: 'APPROVED' } })).status()).toBe(200);
    await page.goto('/attendance');
    await expect(page.getByRole('button', { name: `Tiết 1: QA Partial Subject (${classA})`, exact: true })).toBeVisible();
    await page.getByLabel('Ngày', { exact: true }).click();
    const picker = page.locator('.ant-picker-dropdown:visible');
    if (source.slice(0, 7) !== destination.slice(0, 7)) await picker.locator('.ant-picker-header-next-btn').click();
    await picker.locator(`td[title="${destination}"]:not(.ant-picker-cell-disabled)`).click();
    await expect(page.getByLabel('Ngày', { exact: true })).toHaveValue(formatFullDate(destination));
    await expect(page.getByRole('button', { name: `Tiết 7: QA Partial Subject (${classA}) · Dạy bù`, exact: true })).toBeVisible();
  });
}

test('failed availability lookup blocks submission and retry restores valid choices', async ({ page, request }) => {
  const retrySource = futureMonday(4);
  const retryDestination = addDays(retrySource, 1);
  const response = await request.post('/v1/api/leave-requests', { headers: teacherHeaders, data: {
    type: 'TEACHER_ABSENCE', reason: 'Demo retry', fromDate: retrySource, toDate: retrySource, absenceScope: 'PERIODS',
    absenceSlots: [{ timetableId: tableA, date: retrySource, period: 2 }],
  } });
  expect(response.status()).toBe(201);
  const absence = (await response.json()).data;
  expect((await request.patch(`/v1/api/leave-requests/${absence._id}/review`, { headers, data: { status: 'APPROVED' } })).status()).toBe(200);
  await page.route('**/v1/api/leave-requests/makeup-availability', route => route.fulfill({ json: { EC: -1, EM: 'Không kiểm tra được lịch DEMO' } }));
  await login(page, retrySource);
  const dialog = await openMakeup(page, retrySource, retryDestination);
  await expect(dialog.getByText('Không kiểm tra được lịch DEMO', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Tiết dạy bù', { exact: true })).toBeDisabled();
  let writes = 0;
  page.on('request', r => { if (r.url().endsWith('/leave-requests') && r.method() === 'POST') writes += 1; });
  await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
  await expect(dialog.getByText('Chọn tiết dạy bù còn trống', { exact: true })).toBeVisible();
  expect(writes).toBe(0);
  await page.unroute('**/v1/api/leave-requests/makeup-availability');
  await dialog.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(dialog.getByText('7/10 tiết còn trống theo lịch đã duyệt', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Tiết dạy bù', { exact: true })).toBeEnabled();
});
