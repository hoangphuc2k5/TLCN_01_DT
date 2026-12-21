import { test, expect } from '@playwright/test';

test.beforeAll(async ({ request }) => {
  const login = await request.post('/v1/api/auth/login', { data: { email: 'admin0@test.invalid', password: 'Phase0@Test123' } });
  const token = (await login.json()).data.access_token;
  const headers = { Authorization: `Bearer ${token}` };
  const classes = (await (await request.get('/v1/api/classes', { headers })).json()).data;
  const teachers = (await (await request.get('/v1/api/users/directory?role=SUBJECT_TEACHER', { headers })).json()).data;
  const subjects = (await (await request.get('/v1/api/subjects', { headers })).json()).data;
  const teacher = teachers.find(item => item.email === 'security0@test.invalid');
  const created = await request.post('/v1/api/subjects', { headers, data: { name: 'QA Literature', code: 'LIT_SELECTORS', gradeLevels: [10] } });
  expect(created.status()).toBe(201);
  const literature = (await created.json()).data;
  for (const [name, subjectId] of [['QA Class 0', literature._id], ['QA Transfer Class 0', subjects.find(item => item.code === 'MATH')._id]]) {
    const cls = classes.find(item => item.name === name);
    const response = await request.post('/v1/api/assignments', { headers, data: { teacherId: teacher._id, classId: cls._id, subjectId, academicYearId: cls.academicYearId._id || cls.academicYearId } });
    expect(response.status()).toBe(201);
  }
});

async function login(page, account = 'security0') {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
async function choose(page, dialog, label, option) {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  await dialog.getByLabel(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: option }).click();
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}
async function subjectChoices(page, dialog, label = 'Môn') {
  await dialog.getByLabel(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(1);
  await expect(page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').first()).toBeVisible();
  return page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').allTextContents();
}

for (const width of [360, 768, 1280]) {
  test(`teacher subject choices and stale selections follow assigned class at ${width}px`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 1000 });
    await login(page);
    for (const [route, button] of [['/assignments', 'Giao bài tập'], ['/grades', 'Nhập / cập nhật điểm']]) {
      await page.goto(route);
      if (route !== '/grades') await page.getByRole('button', { name: button, exact: true }).click();
      const dialog = route === '/grades' ? page.getByRole('region', { name: 'Sổ điểm nhập trực tiếp', exact: true }) : page.getByRole('dialog');
      await choose(page, dialog, 'Lớp', 'QA Class 0');
      expect(await subjectChoices(page, dialog)).toEqual(['QA Literature']);
      await page.locator('.ant-select-dropdown:visible .ant-select-item-option').click();
      await choose(page, dialog, 'Lớp', 'QA Transfer Class 0');
      expect(await subjectChoices(page, dialog)).toEqual(['QA Math']);
      await dialog.getByLabel('Môn', { exact: true }).press('Escape');
      await page.screenshot({ path: `test-results/teaching-scope-${route.slice(1)}-${width}.png`, fullPage: true });
      const bounds = await dialog.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    }
  });
}

test('teacher can save homework and grades for the assigned Literature class', async ({ page }) => {
  test.setTimeout(60000);
  await login(page);
  await page.goto('/assignments');
  await page.getByRole('button', { name: 'Giao bài tập', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tiêu đề', { exact: true }).fill('QA Literature scoped homework');
  await choose(page, dialog, 'Lớp', 'QA Class 0');
  await choose(page, dialog, 'Môn', 'QA Literature');
  await dialog.getByLabel('Hạn nộp', { exact: true }).fill(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 16));
  let saved = page.waitForResponse(r => r.url().endsWith('/v1/api/homeworks') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
  expect((await saved).status()).toBe(201);
  await expect(dialog).toBeHidden();
  await page.goto('/grades');
  dialog = page.getByRole('region', { name: 'Sổ điểm nhập trực tiếp', exact: true });
  await choose(page, dialog, 'Lớp', 'QA Class 0');
  await choose(page, dialog, 'Môn', 'QA Literature');
  await dialog.getByLabel('Miệng 1 — student 0', { exact: true }).fill('8');
  saved = page.waitForResponse(r => r.url().endsWith('/v1/api/grades') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Lưu 1 học sinh', exact: true }).click();
  expect((await saved).status()).toBe(200);
  await expect(dialog.getByText('Đã lưu', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('exam creation, Excel import and lesson plans use the same subject restrictions', async ({ page }) => {
  test.setTimeout(60000);
  await login(page);
  for (const [route, button, classLabel, subjectLabel] of [
    ['/exams', 'Tạo đề thi', 'Lớp học', 'Môn học'],
    ['/exams', /Import đề thi \(Excel\)/, 'Lớp học', 'Môn học'],
    ['/lesson-plans', 'Soạn giáo án', 'Lớp', 'Môn'],
  ]) {
    await page.goto(route);
    await page.getByRole('button', { name: button, exact: typeof button === 'string' }).click();
    const dialog = page.getByRole('dialog');
    await choose(page, dialog, classLabel, 'QA Class 0');
    expect(await subjectChoices(page, dialog, subjectLabel)).toEqual(['QA Literature']);
    await dialog.getByLabel(subjectLabel, { exact: true }).press('Escape');
  }
});

test('failed assignment lookup disables teacher choices without offering unrelated subjects', async ({ page }) => {
  await page.route('**/v1/api/assignments', route => route.fulfill({ status: 503, json: { EC: 1, EM: 'Fixture unavailable' } }));
  await login(page);
  await page.goto('/assignments');
  await page.getByRole('button', { name: 'Giao bài tập', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Không tải được phân công giảng dạy. Vui lòng tải lại trang.')).toBeVisible();
  await expect(dialog.getByLabel('Môn', { exact: true })).toBeDisabled();
});

test('school administration retains all subject choices', async ({ page }) => {
  await login(page, 'admin0');
  await page.goto('/assignments');
  await page.getByRole('button', { name: 'Tạo bài tập', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await choose(page, dialog, 'Lớp', 'QA Class 0');
  expect((await subjectChoices(page, dialog)).sort()).toEqual(['QA Literature', 'QA Math']);
});
