import { test, expect } from '@playwright/test';

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
async function openPage(page, path, endpoint = path) {
  const response = page.waitForResponse(r => r.url().includes(`/v1/api${endpoint}`) && r.request().method() === 'GET');
  await page.goto(path);
  expect((await response).status()).toBe(200);
}

for (const [path, endpoint, forbidden] of [
  ['/grades', '/grades', ['Nhập / cập nhật điểm', 'upload Import Excel']],
  ['/attendance', '/attendance', ['Lưu điểm danh', 'upload Import Excel']],
  ['/fees', '/fees', ['Tạo hóa đơn', 'Thu tiền', 'upload Import Excel']],
  ['/materials', '/materials', ['Thêm học liệu', 'Xóa']],
  ['/exams', '/exams', ['Tạo đề thi', 'Mở đề', 'Làm bài']],
  ['/library', '/library/books', ['Thêm sách']],
  ['/facilities', '/facilities', ['Đăng ký mượn', 'Duyệt', 'Từ chối']],
  ['/conduct', '/conduct', ['Nhập hạnh kiểm']],
  ['/templates', '/templates', ['Tạo mẫu', 'Áp dụng cho trường']],
  ['/support', '/support-tickets', ['Tạo ticket hỗ trợ']],
  ['/classes', '/classes', ['Thêm lớp', 'Thêm năm học']],
  ['/subscriptions', '/subscriptions', ['Gán / cập nhật gói']],
  ['/schools', '/schools', ['Thêm trường', 'Sửa', 'Xóa']],
  ['/announcements', '/announcements', ['Soạn thông báo', 'Xóa']],
  ['/calendar', '/calendar', ['Thêm sự kiện', 'Xóa']],
]) {
  test(`reader has no write controls on ${path}`, async ({ page }) => {
    await login(page, 'reader0');
    await openPage(page, path, endpoint);
    if (path === '/announcements') await page.getByRole('tab', { name: 'Hệ thống', exact: true }).click();
    for (const name of forbidden) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    if (path === '/library') {
      await page.getByRole('tab', { name: 'Mượn / Trả' }).click();
      await expect(page.getByRole('button', { name: 'Cho mượn', exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Trả sách', exact: true })).toHaveCount(0);
    }
    if (['/grades', '/attendance', '/fees'].includes(path)) await expect(page.getByRole('button', { name: 'Xuất Excel', exact: true })).toBeVisible();
    if (path === '/grades') {
      await expect(page.getByRole('region', { name: 'Sổ điểm nhập trực tiếp', exact: true })).toHaveCount(0);
      await expect(page.locator('.grade-entry-table input')).toHaveCount(0);
      await page.screenshot({ path: 'test-results/reader-grades.png', fullPage: true });
    }
  });
}

test('custom reader cannot bypass menu using direct URL', async ({ page }) => {
  await login(page, 'reader0');
  await expect(page.locator('a[href="/roles"]')).toHaveCount(0);
  await page.goto('/roles');
  await expect(page.getByRole('button', { name: 'Tạo vai trò', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('custom create-only role can add material without delete or users permission', async ({ page }) => {
  await login(page, 'creator0');
  await openPage(page, '/materials');
  await page.getByRole('button', { name: 'Thêm học liệu', exact: true }).click();
  await page.getByLabel('Tiêu đề', { exact: true }).fill('QA created material');
  const saved = page.waitForResponse(r => r.url().endsWith('/v1/api/materials') && r.request().method() === 'POST');
  await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý', exact: true }).click();
  expect((await saved).status()).toBe(201);
  await expect(page.getByRole('cell', { name: 'QA created material', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xóa', exact: true })).toHaveCount(0);
});

test('parent sees only own child in grades, fees and nested attendance', async ({ page }) => {
  await login(page, 'parent0');
  for (const path of ['/grades', '/fees']) {
    await openPage(page, path);
    await expect(page.getByRole('cell', { name: 'student 0', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'peer 0', exact: true })).toHaveCount(0);
    await expect(page.getByRole('cell', { name: 'student 1', exact: true })).toHaveCount(0);
  }
  await openPage(page, '/attendance');
  const originalSession = page.getByRole('row').filter({ has: page.getByRole('cell', { name: '01/09/2026', exact: true }) });
  await expect(originalSession).toContainText('Có mặt');
  await originalSession.getByRole('button', { name: 'Mở rộng dòng', exact: true }).click();
  await expect(page.getByText('Buổi này không có ghi chú.')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'student 0', exact: true })).toHaveCount(0);
  await expect(page.getByRole('cell', { name: 'peer 0', exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/parent-attendance.png', fullPage: true });
});

test('student opens a personal grades page from the sidebar', async ({ page }) => {
  await login(page, 'student0');
  const academics = page.locator('.app-dashboard-menu .ant-menu-submenu-title').filter({ hasText: 'HỌC VỤ' });
  if (await academics.getAttribute('aria-expanded') !== 'true') await academics.click();
  const gradeRequest = page.waitForResponse(response => new URL(response.url()).pathname === '/v1/api/grades' && response.request().method() === 'GET');
  await page.locator('.app-dashboard-menu').getByRole('link', { name: 'Điểm số', exact: true }).click();
  await expect(page).toHaveURL(/\/grades$/);
  await expect(page.getByRole('heading', { name: 'Điểm số', exact: true })).toBeVisible();
  const grades = (await (await gradeRequest).json()).data;
  expect(grades.map(grade => grade.studentId.name)).toEqual(['student 0']);

  const panel = page.getByRole('region', { name: 'Bảng điểm cá nhân' });
  const math = panel.getByRole('row').filter({ hasText: 'QA Math' });
  await expect(math.getByRole('cell', { name: '8', exact: true })).toBeVisible();
  await expect(math).toContainText('QA Class 0');
  await expect(panel.getByRole('heading', { name: 'Năm học 2026-2027' })).toBeVisible();
  const term = panel.getByRole('region', { name: 'Học kỳ 1 · 2026-2027' });
  await expect(term.getByText('Điểm TB học kỳ', { exact: true })).toBeVisible();
  await expect(term.getByText('Hạnh kiểm', { exact: true })).toBeVisible();
  await expect(panel.getByRole('columnheader', { name: 'Học sinh', exact: true })).toHaveCount(0);
  await expect(page.getByText('Bảng tổng kết ĐTB & Học lực cả lớp', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nhập điểm trực tiếp' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Xuất Excel', exact: true })).toBeEnabled();

  const semesterTwo = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/v1/api/grades' && url.searchParams.get('semester') === '2';
  });
  const semesterFilter = panel.locator('.ant-select[aria-label="Lọc theo học kỳ"] .ant-select-selector');
  await semesterFilter.click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').getByText('Học kỳ 2', { exact: true }).click();
  expect((await semesterTwo).status()).toBe(200);
  await expect(panel.getByText('Chưa có điểm trong kỳ đã chọn', { exact: true })).toBeVisible();
  await semesterFilter.click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').getByText('Học kỳ 1', { exact: true }).click();
  await expect(math).toBeVisible();

  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(panel).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  }
});

test('student grades separate academic years and semesters with a summary after each table', async ({ page }) => {
  await login(page, 'student0');
  const currentYear = { _id: '2026', name: '2026-2027', startDate: '2026-08-01' };
  const pastYear = { _id: '2025', name: '2025-2026', startDate: '2025-08-01' };
  const grade = (academicYearId, semester, name, average) => ({
    _id: `${academicYearId}-${semester}-${name}`, academicYearId, semester,
    subjectId: { name }, classId: { name: 'Lớp QA' }, average,
  });
  await page.route('**/v1/api/academic-years', route => route.fulfill({ json: { EC: 0, data: [pastYear, currentYear] } }));
  await page.route('**/v1/api/grades', route => route.fulfill({ json: { EC: 0, data: [
    grade(currentYear._id, 1, 'Toán', 9), grade(currentYear._id, 1, 'Ngữ văn', 6),
    grade(currentYear._id, 2, 'Tin học', 5), grade(pastYear._id, 1, 'Vật lí', 8.5),
  ] } }));
  await page.route('**/v1/api/conduct', route => route.fulfill({ json: { EC: 0, data: [
    { academicYearId: currentYear, semester: 1, rating: 'TOT' },
    { academicYearId: currentYear, semester: 2, rating: 'KHA' },
    { academicYearId: pastYear, semester: 2, rating: 'TRUNG_BINH' },
  ] } }));

  await page.goto('/grades');
  const panel = page.getByRole('region', { name: 'Bảng điểm cá nhân' });
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(['Năm học 2026-2027', 'Năm học 2025-2026']);
  await expect(panel.getByRole('table')).toHaveCount(4);
  for (const [term, subject, average, conduct, classification] of [
    ['Học kỳ 1 · 2026-2027', 'Toán', '7,5', 'Tốt', 'KHÁ'],
    ['Học kỳ 2 · 2026-2027', 'Tin học', '5', 'Khá', 'TRUNG BÌNH'],
    ['Học kỳ 1 · 2025-2026', 'Vật lí', '8,5', 'Chưa có', 'GIỎI'],
  ]) {
    const section = panel.getByRole('region', { name: term, exact: true });
    await expect(section.getByRole('table').getByRole('row').filter({ hasText: subject })).toBeVisible();
    await expect(section.locator('dl dd')).toHaveText([average, conduct, classification]);
  }
  const conductOnly = panel.getByRole('region', { name: 'Học kỳ 2 · 2025-2026', exact: true });
  await expect(conductOnly.getByText('Chưa có điểm môn học')).toBeVisible();
  await expect(conductOnly.locator('dl dd')).toHaveText(['—', 'Trung bình', '—']);
});

test('parent dashboard excludes stale foreign child and receives class notice', async ({ page }) => {
  await login(page, 'parent0');
  const loaded = page.waitForResponse(r => r.url().endsWith('/v1/api/dashboard'));
  await page.reload();
  const data = (await (await loaded).json()).data;
  expect(data.stats.find(s => s.key === 'children').value).toBe(1);
  expect(data.grades.every(g => g.studentId.name === 'student 0')).toBe(true);
  const childCount = page.locator('.dashboard-metric').filter({ has: page.getByText('Con em', { exact: true }) }).locator('strong');
  await expect(childCount).toHaveText('1');
  await expect(page.getByRole('heading', { name: 'Kết quả học tập của các con', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Thông tin cần theo dõi', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'student 0', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'peer 0', exact: true })).toHaveCount(0);
  await openPage(page, '/announcements');
  await page.getByRole('tab', { name: 'Hệ thống', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'QA Parent Notice 0', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'QA Parent Notice 1', exact: true })).toHaveCount(0);
});

test('teacher cannot see another author private material', async ({ page }) => {
  await login(page, 'teacher0');
  await openPage(page, '/materials');
  await expect(page.getByRole('cell', { name: 'QA Material 0', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'QA Private Material 0', exact: true })).toHaveCount(0);
});

test('student submits exam through UI without seeing unpublished score', async ({ page }) => {
  await login(page, 'student0');
  await openPage(page, '/exams');
  await expect(page.getByRole('cell', { name: 'QA Exam 1', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Làm bài', exact: true }).click();
  await page.getByRole('radio', { name: 'A. 2', exact: true }).check();
  const submitted = page.waitForResponse(r => r.url().includes('/submit') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Nộp bài', exact: true }).click();
  expect((await submitted).status()).toBe(200);
  await expect(page.getByRole('cell', { name: 'Chưa công bố', exact: true })).toBeVisible();
});

test('librarian can choose scoped student, and cannot approve own request', async ({ page }) => {
  await login(page, 'librarian0');
  await openPage(page, '/library', '/library/books');
  await page.getByRole('tab', { name: 'Mượn / Trả' }).click();
  await page.getByRole('button', { name: 'Cho mượn', exact: true }).click();
  await page.getByLabel('Học sinh', { exact: true }).click();
  await expect(page.getByTitle('student 0', { exact: true })).toBeVisible();
  await expect(page.getByTitle('student 1', { exact: true })).toHaveCount(0);
  await openPage(page, '/facilities');
  const own = page.getByRole('row').filter({ hasText: 'QA Room librarian 0' });
  await expect(own.getByRole('button', { name: 'Duyệt', exact: true })).toHaveCount(0);
  const other = page.getByRole('row').filter({ hasText: 'QA Room teacher 0' });
  const approved = page.waitForResponse(r => r.url().includes('/review') && r.request().method() === 'PATCH');
  await other.getByRole('button', { name: 'Duyệt', exact: true }).click();
  expect((await approved).status()).toBe(200);
  await expect(other.getByText('Đã duyệt', { exact: true })).toBeVisible();
});

test('teacher updates a grade for an assigned class using the UI', async ({ page }) => {
  await login(page, 'teacher0');
  await openPage(page, '/grades');
  const panel = page.getByRole('region', { name: 'Sổ điểm nhập trực tiếp', exact: true });
  for (const [label, option] of [['Lớp', 'QA Class 0'], ['Môn', 'QA Math']]) {
    await panel.getByLabel(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: option }).click();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  }
  await page.getByLabel('Cuối kỳ — student 0', { exact: true }).fill('9');
  const saved = page.waitForResponse(r => r.url().endsWith('/v1/api/grades') && r.request().method() === 'POST');
  await panel.getByRole('button', { name: 'Lưu 1 học sinh', exact: true }).click();
  expect((await saved).status()).toBe(200);
  await expect(panel.getByText('Đã lưu', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(panel.getByRole('row').filter({ hasText: 'student 0' }).locator('.grade-average')).toHaveText('9');
  await page.screenshot({ path: 'test-results/teacher-grade-saved.png', fullPage: true });
});

test('school admin sees edit only for owned roles after reloading account data', async ({ page }) => {
  await login(page, 'admin0');
  await openPage(page, '/roles');
  const owned = page.getByRole('row').filter({ hasText: 'QA_LOCAL_0' });
  await expect(owned.getByRole('button', { name: 'Sửa', exact: true })).toBeVisible();
  const shared = page.getByRole('row').filter({ hasText: 'QA_READER' });
  await expect(shared.getByRole('button', { name: 'Sửa', exact: true })).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: 'QA_LOCAL_1' })).toHaveCount(0);
  await openPage(page, '/announcements');
  await page.getByRole('tab', { name: 'Hệ thống', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'QA Notice 0' }).getByRole('button', { name: 'Xóa', exact: true })).toBeVisible();
});

test('pilot modules use the shared page heading', async ({ page }) => {
  await login(page, 'admin0');
  const standardizedPages = [
    ['/attendance', null, 'Điểm danh'],
    ['/timetable', '/timetables', 'Thời khóa biểu'],
    ['/admissions', '/admissions', 'Tuyển sinh'],
    ['/grades', '/grades', 'Điểm số'],
    ['/fees', '/fees', 'Học phí'],
    ['/materials', '/materials', 'Học liệu'],
  ];
  for (const mobile of [false, true]) {
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });
    for (const [path, endpoint, title] of standardizedPages) {
      if (endpoint) {
        await openPage(page, path, endpoint);
      } else {
        // Attendance records load only after a lesson is selected.
        await page.goto(path);
        await expect(page.getByLabel('Ngày', { exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Lưu điểm danh', exact: true })).toBeDisabled();
      }
      await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
      if (mobile) expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  }
});
