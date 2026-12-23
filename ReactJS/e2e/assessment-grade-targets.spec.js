import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const scenarioPassword = 'Integration@Test123456!';
let teacherHeaders, studentHeaders, teacherAccount, className, studentName;
test.beforeAll(async ({ request }, testInfo) => {
  const suffix = testInfo.workerIndex;
  teacherAccount = `assessment-teacher-${suffix}`;
  const studentAccount = `assessment-student-${suffix}`;
  className = `QA Assessment Class ${suffix}`;
  studentName = `QA Assessment Student ${suffix}`;
  const admin = await request.post('/v1/api/auth/login', { data: { email: 'admin0@test.invalid', password: 'Phase0@Test123' } });
  const headers = { Authorization: `Bearer ${(await admin.json()).data.access_token}` };
  const create = async (path, data) => {
    const response = await request.post(`/v1/api${path}`, { headers, data });
    const result = await response.json();
    expect(response.status(), result.EM).toBe(201);
    return result.data;
  };
  const classes = (await (await request.get('/v1/api/classes', { headers })).json()).data;
  const academicYearId = classes.find(item => item.name === 'QA Class 0').academicYearId._id;
  const subjects = (await (await request.get('/v1/api/subjects', { headers })).json()).data;
  const subjectId = subjects.find(item => item.code === 'MATH')._id;
  const cls = await create('/classes', { name: className, gradeLevel: 10, academicYearId });
  const teacher = await create('/users', { name: `QA Assessment Teacher ${suffix}`, email: `${teacherAccount}@test.invalid`, password: scenarioPassword, role: 'SUBJECT_TEACHER' });
  await create('/users', { name: studentName, email: `${studentAccount}@test.invalid`, password: scenarioPassword, role: 'STUDENT', classId: cls._id });
  await create('/assignments', { teacherId: teacher._id, classId: cls._id, subjectId, academicYearId });
  // Grade-source records are intentionally retained by the application. Keep
  // this scenario separate from the editable gradebook and core fixture users.
  for (const account of [teacherAccount, studentAccount]) {
    const response = await request.post('/v1/api/auth/login', { data: { email: `${account}@test.invalid`, password: scenarioPassword } });
    const headers = { Authorization: `Bearer ${(await response.json()).data.access_token}` };
    if (account === teacherAccount) teacherHeaders = headers; else studentHeaders = headers;
  }
});
async function login(page) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${teacherAccount}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(scenarioPassword);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
async function choose(page, parent, label, option) {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  await parent.getByLabel(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: option }).click();
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}
async function gradebook(page) {
  await page.goto('/grades');
  const panel = page.getByRole('region', { name: 'Sổ điểm nhập trực tiếp', exact: true });
  await expect(panel.locator('.grade-entry-table input').first()).toBeVisible();
  await choose(page, panel, 'Lớp', className);
  await choose(page, panel, 'Môn', 'QA Math');
  await choose(page, panel, 'Học kỳ', 'Học kỳ II');
  await expect(panel.getByLabel(`Miệng 1 — ${studentName}`, { exact: true })).toBeVisible();
  return panel;
}
for (const [index, width] of [360, 768, 1280].entries()) {
  test(`homework selected oral column is auto-filled after UI grading at ${width}px`, async ({ page, request }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 1000 });
    await login(page);
    await page.goto('/assignments');
    await page.getByRole('button', { name: 'Giao bài tập', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const title = `QA oral ${index + 1} ${width}`;
    await dialog.getByLabel('Tiêu đề', { exact: true }).fill(title);
    await choose(page, dialog, 'Lớp', className);
    await choose(page, dialog, 'Môn', 'QA Math');
    await choose(page, dialog, 'Ghi kết quả vào sổ điểm', `Miệng ${index + 1}`);
    await choose(page, dialog, 'Học kỳ nhận kết quả', 'Học kỳ 2');
    await dialog.getByLabel('Điểm tối đa', { exact: true }).fill('20');
    await dialog.getByLabel('Thời gian kết thúc / Hạn nộp', { exact: true }).fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
    const bounds = await dialog.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    expect(await page.evaluate(async () => (await window.axe.run('.ant-modal-content', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(item => item.id))).toEqual([]);
    await page.screenshot({ path: `test-results/assessment-target-${width}.png`, fullPage: true });
    const created = page.waitForResponse(r => r.url().endsWith('/v1/api/homeworks') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const homework = (await response.json()).data;
    expect(homework.gradeTarget).toEqual({ semester: 2, type: 'ORAL', oralSlot: index + 1 });
    expect((await request.patch(`/v1/api/homeworks/${homework._id}/publish`, { headers: teacherHeaders })).status()).toBe(200);
    const submission = await request.post(`/v1/api/homeworks/${homework._id}/submissions`, { headers: studentHeaders, data: { answerText: 'QA answer' } });
    expect(submission.status()).toBe(201);
    await page.reload();
    await page.getByRole('row').filter({ hasText: title }).getByRole('button', { name: 'Bài nộp', exact: true }).click();
    const roster = page.getByRole('dialog', { name: /Bài nộp:/ });
    await roster.getByRole('button', { name: 'Chấm bài', exact: true }).click();
    const grading = page.getByRole('dialog', { name: /Chấm bài ·/ });
    await grading.getByLabel('Điểm', { exact: true }).fill('15');
    const saved = page.waitForResponse(r => /assignment-submissions\/[^/]+\/grade$/.test(r.url()) && r.request().method() === 'PATCH');
    await grading.getByRole('button', { name: 'Lưu', exact: true }).click();
    expect((await (await saved).json()).data.gradeSyncStatus).toBe('SYNCED');
    await expect(roster.getByText('Đã ghi', { exact: true })).toBeVisible();
    const panel = await gradebook(page);
    const input = panel.getByLabel(`Miệng ${index + 1} — ${studentName}`, { exact: true });
    await expect(input).toHaveValue('7,5'); await expect(input).toHaveAttribute('readonly', '');
    await expect(panel.getByRole('columnheader', { name: /Điểm khác/ })).toHaveCount(0);
    await expect(panel.getByRole('row').filter({ hasText: studentName }).locator('.grade-score-details')).toHaveCount(0);
  });
}
test('exam builder target persists and a completed exam fills the selected final column', async ({ page, request }) => {
  await login(page);
  await page.goto('/exams');
  await page.getByRole('button', { name: 'Tạo đề thi', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tiêu đề đề thi', { exact: true }).fill('QA linked final exam');
  await choose(page, dialog, 'Lớp học', className);
  await choose(page, dialog, 'Môn học', 'QA Math');
  await choose(page, dialog, 'Ghi kết quả vào sổ điểm', 'Cuối kỳ');
  await choose(page, dialog, 'Học kỳ nhận kết quả', 'Học kỳ 2');
  await dialog.getByLabel('Nội dung câu hỏi / câu dẫn', { exact: true }).fill('QA Two?');
  await dialog.getByLabel('Điểm tối đa', { exact: true }).fill('2');
  await dialog.getByLabel('Phương án A', { exact: true }).fill('2');
  await dialog.getByLabel('Phương án B', { exact: true }).fill('3');
  await dialog.getByRole('button', { name: /Thêm câu/ }).click();
  const created = page.waitForResponse(r => r.url().endsWith('/v1/api/exams') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Tạo đề thi', exact: true }).click();
  const result = await created;
  expect(result.status()).toBe(201);
  const exam = (await result.json()).data;
  expect(exam.gradeTarget).toEqual({ semester: 2, type: 'FINAL' });
  expect((await request.put(`/v1/api/exams/${exam._id}`, { headers: teacherHeaders, data: { status: 'PUBLISHED' } })).status()).toBe(200);
  const start = await request.post(`/v1/api/exams/${exam._id}/attempts`, { headers: studentHeaders });
  const submitted = await request.post(`/v1/api/exam-attempts/${(await start.json()).data._id}/submit`, { headers: studentHeaders, data: { answers: [{ questionId: exam.questions[0]._id, answerKey: 'A' }] } });
  expect((await submitted.json()).data.gradeSyncStatus).toBe('SYNCED');
  const panel = await gradebook(page);
  await expect(panel.getByLabel(`Cuối kỳ — ${studentName}`, { exact: true })).toHaveValue('10');
  await expect(panel.getByLabel(`Cuối kỳ — ${studentName}`, { exact: true })).toHaveAttribute('readonly', '');
});
test('Excel exam import retains its selected grade target', async ({ page }) => {
  await login(page);
  await page.goto('/exams');
  await page.getByRole('button', { name: /Import đề thi \(Excel\)/ }).click();
  const dialog = page.getByRole('dialog');
  const downloaded = page.waitForEvent('download');
  await dialog.getByRole('button', { name: /Tải file mẫu/ }).click();
  const file = { name: 'grade-target.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: await fs.readFile(await (await downloaded).path()) };
  await choose(page, dialog, 'Lớp học', className);
  await choose(page, dialog, 'Môn học', 'QA Math');
  await choose(page, dialog, 'Ghi kết quả vào sổ điểm', 'Giữa kỳ');
  await choose(page, dialog, 'Học kỳ nhận kết quả', 'Học kỳ 2');
  const imported = page.waitForResponse(r => r.url().endsWith('/v1/api/import/exams') && r.request().method() === 'POST');
  await dialog.locator('input[type="file"]').setInputFiles(file);
  const result = await imported;
  expect(result.status()).toBe(200);
  expect((await result.json()).data.exam.gradeTarget).toEqual({ semester: 2, type: 'MIDTERM' });
});
