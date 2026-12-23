import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let headers, identity;
const manual = [{ type: 'ORAL', score: 5, weight: 1 }, { type: 'QUIZ_15', score: 7, weight: 1 }, { type: 'QUIZ_15', score: 8, weight: 1 }];
test.beforeAll(async ({ request }) => {
  const auth = await request.post('/v1/api/auth/login', { data: { email: 'teacher0@test.invalid', password: 'Phase0@Test123' } });
  headers = { Authorization: `Bearer ${(await auth.json()).data.access_token}` };
  const studentAuth = await request.post('/v1/api/auth/login', { data: { email: 'student0@test.invalid', password: 'Phase0@Test123' } });
  const studentHeaders = { Authorization: `Bearer ${(await studentAuth.json()).data.access_token}` };
  const classes = (await (await request.get('/v1/api/classes', { headers })).json()).data;
  const cls = classes.find(item => item.name === 'QA Class 0');
  const subjects = (await (await request.get('/v1/api/subjects', { headers })).json()).data;
  const students = (await (await request.get(`/v1/api/classes/${cls._id}/students`, { headers })).json()).data;
  identity = { classId: cls._id, academicYearId: cls.academicYearId._id, subjectId: subjects.find(item => item.code === 'MATH')._id, studentId: students.find(item => item.name === 'student 0')._id, semester: 2 };
  const homework = (await (await request.post('/v1/api/homeworks', { headers, data: { ...identity, title: 'QA legacy homework score', dueAt: new Date(Date.now() + 86400000).toISOString(), maxScore: 20 } })).json()).data;
  expect((await request.patch(`/v1/api/homeworks/${homework._id}/publish`, { headers })).status()).toBe(200);
  const submitted = (await (await request.post(`/v1/api/homeworks/${homework._id}/submissions`, { headers: studentHeaders, data: { answerText: 'QA answer' } })).json()).data;
  expect((await request.patch(`/v1/api/assignment-submissions/${submitted._id}/grade`, { headers, data: { score: 15 } })).status()).toBe(200);
  expect((await request.post(`/v1/api/assignment-submissions/${submitted._id}/sync-grade`, { headers, data: { semester: 2 } })).status()).toBe(200);
});
test.beforeEach(async ({ request }) => {
  expect((await request.post('/v1/api/grades', { headers, data: { ...identity, scores: manual } })).status()).toBe(200);
});
async function choose(page, label, name) {
  const panel = page.getByRole('region', { name: 'Sổ điểm nhập trực tiếp', exact: true });
  await panel.getByLabel(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: name }).click();
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}
for (const width of [360, 768, 1280]) {
  test(`supplementary scores remain accessible without a separate column at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/login');
    await page.getByLabel('Email', { exact: true }).fill('teacher0@test.invalid');
    await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/grades');
    const panel = page.getByRole('region', { name: 'Sổ điểm nhập trực tiếp', exact: true });
    await expect(panel.locator('.grade-entry-table input').first()).toBeVisible();
    await choose(page, 'Lớp', 'QA Class 0'); await choose(page, 'Môn', 'QA Math'); await choose(page, 'Học kỳ', 'Học kỳ II');
    const row = panel.getByRole('row').filter({ hasText: 'student 0' });
    await expect(row.locator('.grade-average')).toHaveText('6,88');
    await expect(page.getByRole('columnheader', { name: /Điểm khác/ })).toHaveCount(0);
    const details = row.locator('details');
    await expect(details).not.toHaveAttribute('open');
    await details.locator('summary').press('Enter');
    await expect(details).toHaveAttribute('open', '');
    await expect(details.getByText('QA legacy homework score', { exact: false })).toBeVisible();
    await expect(details.locator('li')).toHaveCount(2);
    await expect(details).toContainText('7,5'); await expect(details).toContainText('Hệ số 1');
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    expect(await page.evaluate(async () => (await window.axe.run('.grade-entry-panel', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(item => item.id))).toEqual([]);
    await row.getByLabel('Miệng 1 — student 0', { exact: true }).fill('6');
    const saved = page.waitForResponse(r => r.url().endsWith('/v1/api/grades') && r.request().method() === 'POST');
    await panel.getByRole('button', { name: 'Lưu 1 học sinh', exact: true }).click();
    const result = await (await saved).json();
    expect(result.data.scores).toHaveLength(4);
    expect(result.data.scores.filter(item => item.sourceSubmissionId)).toHaveLength(1);
    expect(result.data.average).toBe(7.13);
    await expect(row.locator('.grade-average')).toHaveText('7,13');
    await expect(panel.getByRole('button', { name: 'Xem tất cả điểm', exact: true })).toBeEnabled();
    await panel.getByRole('button', { name: 'Xem tất cả điểm', exact: true }).click();
    await expect(page.getByRole('columnheader', { name: /Điểm khác/ })).toHaveCount(0);
    const lookup = page.getByRole('row').filter({ hasText: 'student 0' }).filter({ hasText: '7,13' });
    await lookup.locator('summary').click();
    await expect(lookup.locator('li')).toHaveCount(2);
    await expect(lookup).toContainText('7,5');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/grade-score-details-${width}.png`, fullPage: true });
  });
}
