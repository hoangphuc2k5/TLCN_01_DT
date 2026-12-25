import { test, expect } from '@playwright/test';

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
function nextMonday() {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  const days = (8 - date.getUTCDay()) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function nextDay(dateString) {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
const localToday = page => page.evaluate(() => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
});
async function showSchedule(page, fromDate = '2026-09-07', end = '2026-09-08') {
  const initialSchedule = page.waitForResponse(r => r.url().includes('/timetables/schedule?'));
  await page.goto('/timetable');
  await initialSchedule;
  const loadButton = page.getByRole('button', { name: 'Xem lịch', exact: true });
  await expect(loadButton).toBeEnabled();
  await page.getByLabel('Lịch từ ngày').fill(fromDate);
  await page.getByLabel('Lịch đến ngày').fill(end);
  const [response] = await Promise.all([
    page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname.endsWith('/timetables/schedule')
        && url.searchParams.get('fromDate') === fromDate;
    }),
    loadButton.click(),
  ]);
  expect(response.status()).toBe(200);
}
test('teacher cannot open a leave request for a past timetable lesson', async ({ page }) => {
  await login(page, 'teacher0');
  await showSchedule(page);
  await expect(page.getByRole('button', { name: /Xin nghỉ tiết 1 ngày 07\/09\/2026/ })).toHaveCount(0);
});
test('teacher opens the dated timetable with the personal teacher scope', async ({ page }) => {
  await login(page, 'teacher0');
  const loaded = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/timetables/schedule') && response.request().method() === 'GET';
  });
  await page.goto('/timetable');
  expect((await loaded).status()).toBe(200);
});
test('teacher submits absence and structured makeup; admin approval updates parent timetable', async ({ browser }) => {
  const teacherContext = await browser.newContext();
  const adminContext = await browser.newContext();
  const parentContext = await browser.newContext();
  try {
    const teacher = await teacherContext.newPage(), admin = await adminContext.newPage(), parent = await parentContext.newPage();
    const absenceDate = nextMonday(), makeupDate = nextDay(absenceDate);
    await login(teacher, 'teacher0');
    await teacher.goto('/leave');
    await teacher.getByRole('button', { name: 'Gửi đơn', exact: true }).click();
    let dialog = teacher.getByRole('dialog');
    await expect(dialog.getByLabel('Từ ngày', { exact: true })).toHaveAttribute('min', await localToday(teacher));
    await dialog.getByLabel('Lý do', { exact: true }).fill('QA teaching absence');
    await dialog.getByLabel('Từ ngày', { exact: true }).fill(absenceDate);
    await dialog.getByLabel('Đến ngày', { exact: true }).fill(absenceDate);
    const sent = teacher.waitForResponse(r => r.url().endsWith('/leave-requests') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    expect((await sent).status()).toBe(201);
    await expect(dialog).toBeHidden();
    await login(admin, 'admin0');
    await admin.goto('/leave');
    let row = admin.getByRole('row').filter({ hasText: 'QA teaching absence' });
    const absenceReview = admin.waitForResponse(r => r.url().endsWith('/review') && r.request().method() === 'PATCH');
    await row.getByRole('button', { name: 'Duyệt', exact: true }).click();
    const absenceReviewResponse = await absenceReview;
    expect(absenceReviewResponse.status()).toBe(200);
    await expect(row.getByText('Đã duyệt', { exact: true })).toBeVisible();
    await teacher.getByRole('button', { name: 'Gửi đơn', exact: true }).click();
    dialog = teacher.getByRole('dialog');
    await dialog.getByLabel('Loại đơn', { exact: true }).press('ArrowDown');
    await teacher.getByText('Đề xuất dạy bù', { exact: true }).last().click();
    await dialog.getByLabel('Lý do', { exact: true }).fill('QA makeup lesson');
    await dialog.getByLabel('Ngày nghỉ cần dạy bù', { exact: true }).fill(absenceDate);
    await expect(dialog.getByLabel('Ngày dạy bù', { exact: true })).toHaveAttribute('min', makeupDate);
    await dialog.getByLabel('Tiết nghỉ', { exact: true }).press('ArrowDown');
    await teacher.getByText('QA Class 0 · Tiết 1 · QA Math', { exact: true }).click();
    await dialog.getByLabel('Ngày dạy bù', { exact: true }).fill(makeupDate);
    await dialog.getByLabel('Phòng dạy bù', { exact: true }).fill('QA Makeup Room');
    await expect(dialog.getByText('10/10 tiết còn trống theo lịch đã duyệt', { exact: true })).toBeVisible();
    await dialog.getByLabel('Tiết dạy bù', { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
    await teacher.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'Tiết 4 · Trống' }).click();
    const submitted = teacher.waitForResponse(r => r.url().endsWith('/leave-requests') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    expect((await submitted).status()).toBe(201);
    await expect(dialog).toBeHidden();
    await admin.reload();
    row = admin.getByRole('row').filter({ hasText: 'QA makeup lesson' });
    await expect(row.getByText('QA Makeup Room', { exact: false })).toBeVisible();
    await row.getByRole('button', { name: 'Duyệt', exact: true }).click();
    await expect(row.getByText('Đã duyệt', { exact: true })).toBeVisible();
    await login(parent, 'parent0');
    await showSchedule(parent, absenceDate, makeupDate);
    await expect(parent.getByText('Nghỉ dạy', { exact: true })).toBeVisible();
    await expect(parent.getByText('Dạy bù', { exact: true })).toBeVisible();
    await expect(parent.getByText('QA Makeup Room', { exact: true })).toBeVisible();
    await expect(parent.getByText('QA teaching absence', { exact: true })).toHaveCount(0);
    await expect(parent.getByText('QA Class 1', { exact: true })).toHaveCount(0);
    await row.getByRole('button', { name: 'Hủy lịch bù', exact: true }).click();
    await admin.getByRole('dialog').getByLabel('Lý do hủy lịch', { exact: true }).fill('QA room unavailable');
    await admin.getByRole('dialog').getByRole('button', { name: 'Đồng ý', exact: true }).click();
    await expect(row.getByText('Đã hủy', { exact: true })).toBeVisible();
    await parent.getByRole('button', { name: 'Xem lịch', exact: true }).click();
    await expect(parent.getByText('Dạy bù', { exact: true })).toHaveCount(0);
    await expect(parent.getByText('Nghỉ dạy', { exact: true })).toBeVisible();
  } finally { await Promise.allSettled([teacherContext.close(), adminContext.close(), parentContext.close()]); }
});
test('student sees own dated timetable and rejects an excessive date range', async ({ page }) => {
  await login(page, 'student1');
  await showSchedule(page);
  const card = page.locator('.ant-card').filter({ hasText: 'Lịch theo ngày' });
  await expect(card.getByText('QA Class 1', { exact: true })).toBeVisible();
  await expect(card.getByText('QA Class 0', { exact: true })).toHaveCount(0);
  await page.getByLabel('Lịch đến ngày').fill('2027-01-01');
  const rejected = page.waitForResponse(r => r.url().includes('/timetables/schedule?') && r.url().includes('2027-01-01'));
  await page.getByRole('button', { name: 'Xem lịch', exact: true }).click();
  expect((await rejected).status()).toBe(400);
  await expect(page.getByText('Khoảng ngày phải từ 1 đến 31 ngày', { exact: true }).first()).toBeVisible();
});

for (const [account, ownClass, otherClass] of [['teacher0', 'QA Class 0', 'QA Class 1'], ['student1', 'QA Class 1', 'QA Class 0']]) {
  test(`${account} sees only their timetable in a day and period grid`, async ({ page }) => {
    await login(page, account);
    await showSchedule(page, '2026-09-07', '2026-09-13');
    const weekly = page.getByRole('table', { name: 'Bảng thời khóa biểu 07/09 – 13/09' });
    await expect(weekly.getByRole('columnheader', { name: 'Thứ hai 07/09' })).toBeVisible();
    await expect(weekly.getByRole('columnheader', { name: 'Chủ nhật 13/09' })).toBeVisible();
    await expect(weekly.locator('[data-slot="1:1"]')).toContainText(ownClass);
    await expect(weekly).not.toContainText(otherClass);
    await expect(page.getByLabel('Loại thời khóa biểu')).toHaveCount(0);
    await expect(page.getByLabel('Lớp học', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Giáo viên', { exact: true })).toHaveCount(0);

    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(weekly).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
    const scrollRegion = page.getByRole('region', { name: 'Bảng thời khóa biểu 07/09 – 13/09' });
    await scrollRegion.focus();
    await expect(scrollRegion).toBeFocused();
    await page.getByRole('tab', { name: 'Lịch định kỳ' }).click();
    const regular = page.getByRole('table', { name: 'Bảng thời khóa biểu định kỳ' });
    await expect(regular.locator('[data-slot="1:1"]')).toContainText('QA Math');
    await expect(regular).not.toContainText(otherClass);
  });
}

test('manual date range is preserved while academic years load', async ({ page }) => {
  await login(page, 'student1');
  let releaseAcademicYears;
  const academicYearsGate = new Promise(resolve => { releaseAcademicYears = resolve; });
  await page.route('**/v1/api/academic-years', async route => {
    await academicYearsGate;
    await route.continue();
  });

  const academicYearsRequest = page.waitForRequest(request => request.url().includes('/v1/api/academic-years'));
  await page.goto('/timetable');
  await academicYearsRequest;
  await page.getByLabel('Lịch từ ngày').fill('2026-09-07');
  await page.getByLabel('Lịch đến ngày').fill('2026-09-08');
  const selectedSchedule = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/timetables/schedule')
      && url.searchParams.get('fromDate') === '2026-09-07'
      && url.searchParams.get('toDate') === '2026-09-08';
  });
  await page.getByRole('button', { name: 'Xem lịch', exact: true }).click();
  expect((await selectedSchedule).status()).toBe(200);

  const academicYearsResponse = page.waitForResponse(response => response.url().includes('/v1/api/academic-years'));
  releaseAcademicYears();
  expect((await academicYearsResponse).status()).toBe(200);
  await expect(page.getByLabel('Lịch từ ngày')).toHaveValue('2026-09-07');
  await expect(page.getByLabel('Lịch đến ngày')).toHaveValue('2026-09-08');
});

test('admin generates and edits a shared class and teacher timetable', async ({ page }) => {
  await login(page, 'admin0');
  await page.goto('/timetable');
  await page.getByLabel('Lớp học', { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: /^QA Class 0$/ }).click();
  await page.getByRole('button', { name: 'Lập / chỉnh lịch' }).click();
  const editor = page.getByRole('dialog');
  const mathRequirement = editor.getByRole('row').filter({ hasText: 'QA Math' }).filter({ hasText: 'teacher 0' });
  await mathRequirement.getByRole('spinbutton', { name: 'Số tiết mỗi tuần' }).fill('2');
  await editor.getByRole('button', { name: 'Khóa', exact: true }).click();
  await editor.getByRole('button', { name: 'Tạo lại phương án' }).click();
  await expect(editor.getByText('2/2 tiết')).toBeVisible();
  const locked = editor.locator('[data-slot="1:1"]');
  await expect(locked.getByRole('button', { name: 'Mở khóa' })).toBeVisible();
  await editor.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(editor.getByText('1/2 tiết')).toBeVisible();
  await editor.getByRole('button', { name: 'Khôi phục' }).click();
  await expect(editor.getByText('2/2 tiết')).toBeVisible();
  const movable = editor.locator('.timetable-lesson-main[draggable="true"]');
  await movable.dragTo(locked);
  await expect(editor.getByText('Không thể di chuyển hoặc hoán đổi tiết đang khóa.')).toBeVisible();
  const destinationKey = await editor.locator('[data-slot="5:5"] .timetable-lesson').count() ? '4:5' : '5:5';
  const destination = editor.locator(`[data-slot="${destinationKey}"]`);
  await movable.click();
  await destination.getByRole('button', { name: /tiết 5/ }).click();
  await expect(destination.getByText('QA Math')).toBeVisible();
  await editor.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(editor).toBeHidden();
  const savedCell = page.locator(`[data-slot="${destinationKey}"]`);
  await expect(savedCell.getByText('QA Math')).toBeVisible();
  await page.getByText('Theo giáo viên', { exact: true }).click();
  await page.getByLabel('Giáo viên', { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: /^teacher 0$/ }).click();
  await expect(savedCell.getByText('QA Class 0')).toBeVisible();
  await savedCell.getByRole('button', { name: 'Chỉnh lịch lớp' }).click();
  await expect(editor.locator('[data-slot="1:1"]').getByRole('button', { name: 'Mở khóa' })).toBeVisible();
  await editor.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(editor).toBeHidden();
  await page.getByText('Theo lớp', { exact: true }).click();
  await page.getByRole('button', { name: 'Chốt lịch', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Chốt lịch' }).click();
  await expect(page.getByText('Đã chốt', { exact: true })).toBeVisible();
});
