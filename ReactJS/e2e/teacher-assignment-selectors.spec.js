import { test, expect } from '@playwright/test';
const scenarioPassword = 'Integration@Test123456!';

let headers, teacherAccount, className, otherClassName;
test.beforeAll(async ({ request }, testInfo) => {
  const login = await request.post('/v1/api/auth/login', { data: { email: 'admin0@test.invalid', password: 'Phase0@Test123' } });
  const token = (await login.json()).data.access_token;
  headers = { Authorization: `Bearer ${token}` };
  const classes = (await (await request.get('/v1/api/classes', { headers })).json()).data;
  const academicYearId = classes.find(item => item.name === 'QA Class 0').academicYearId._id;
  className = `QA Selector Class ${testInfo.workerIndex}`;
  otherClassName = `QA Selector Other ${testInfo.workerIndex}`;
  const scopedClasses = [];
  for (const name of [className, otherClassName]) {
    const createdClass = await request.post('/v1/api/classes', { headers, data: { name, gradeLevel: 10, academicYearId } });
    expect(createdClass.status()).toBe(201);
    scopedClasses.push((await createdClass.json()).data);
  }
  const pupil = await request.post('/v1/api/users', { headers, data: { name: 'QA Selector Student', email: `selector-pupil-${testInfo.workerIndex}@test.invalid`, password: scenarioPassword, role: 'STUDENT', classId: scopedClasses[0]._id } });
  expect(pupil.status()).toBe(201);
  const subjects = (await (await request.get('/v1/api/subjects', { headers })).json()).data;
  teacherAccount = `selector-teacher-${testInfo.workerIndex}`;
  const account = await request.post('/v1/api/users', { headers, data: { name: 'QA Selector Teacher', email: `${teacherAccount}@test.invalid`, password: scenarioPassword, role: 'SUBJECT_TEACHER' } });
  expect(account.status()).toBe(201);
  const teacher = (await account.json()).data;
  const created = await request.post('/v1/api/subjects', { headers, data: { name: 'QA Literature Selectors', code: `LIT_SELECTORS_${testInfo.workerIndex}`, gradeLevels: [10] } });
  expect(created.status()).toBe(201);
  const literature = (await created.json()).data;
  for (const [name, subjectId] of [[className, literature._id], [otherClassName, subjects.find(item => item.code === 'MATH')._id]]) {
    const cls = scopedClasses.find(item => item.name === name);
    const response = await request.post('/v1/api/assignments', { headers, data: { teacherId: teacher._id, classId: cls._id, subjectId, academicYearId } });
    expect(response.status()).toBe(201);
  }
});

async function login(page, account = teacherAccount) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(account === 'admin0' ? 'Phase0@Test123' : scenarioPassword);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
async function choose(page, dialog, label, option) {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  const control = dialog.getByLabel(label, { exact: true });
  await expect(control).toBeEnabled();
  await control.locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  if (await control.getAttribute('readonly') === null) await control.fill(option);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: option }).click();
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}
async function subjectChoices(page, dialog, label = 'Môn') {
  await dialog.getByLabel(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(1);
  await expect(page.locator('.ant-select-dropdown:visible .ant-select-item-option-content').first()).toBeVisible();
  return page.locator('.ant-select-dropdown:visible .ant-select-item-option-content');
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
      await choose(page, dialog, 'Lớp', className);
      await expect(await subjectChoices(page, dialog)).toHaveText(['QA Literature Selectors']);
      await page.locator('.ant-select-dropdown:visible .ant-select-item-option').click();
      await choose(page, dialog, 'Lớp', otherClassName);
      await expect(await subjectChoices(page, dialog)).toHaveText(['QA Math']);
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
  await choose(page, dialog, 'Lớp', className);
  await choose(page, dialog, 'Môn', 'QA Literature Selectors');
  await dialog.getByLabel('Thời gian kết thúc / Hạn nộp', { exact: true }).fill(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 16));
  let saved = page.waitForResponse(r => r.url().endsWith('/v1/api/homeworks') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
  expect((await saved).status()).toBe(201);
  await expect(dialog).toBeHidden();
  await page.goto('/grades');
  dialog = page.getByRole('region', { name: 'Sổ điểm nhập trực tiếp', exact: true });
  await choose(page, dialog, 'Lớp', className);
  await choose(page, dialog, 'Môn', 'QA Literature Selectors');
  await dialog.getByLabel('Miệng 1 — QA Selector Student', { exact: true }).fill('8');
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
    await choose(page, dialog, classLabel, className);
    await expect(await subjectChoices(page, dialog, subjectLabel)).toHaveText(['QA Literature Selectors']);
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

test('school administration retains all subject choices', async ({ page, request }) => {
  await login(page, 'admin0');
  await page.goto('/assignments');
  await page.getByRole('button', { name: 'Tạo bài tập', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await choose(page, dialog, 'Lớp', 'QA Class 0');
  const subjects = (await (await request.get('/v1/api/subjects', { headers })).json()).data;
  const choices = await subjectChoices(page, dialog);
  await expect.poll(async () => (await choices.allTextContents()).sort()).toEqual(subjects.map(item => item.name).sort());
});
