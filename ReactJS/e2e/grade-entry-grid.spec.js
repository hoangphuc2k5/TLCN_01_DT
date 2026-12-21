import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let headers, identity, pupils;
test.beforeAll(async ({ request }) => {
  const result = await request.post('/v1/api/auth/login', { data: { email: 'teacher0@test.invalid', password: 'Phase0@Test123' } });
  headers = { Authorization: `Bearer ${(await result.json()).data.access_token}` };
  const classes = (await (await request.get('/v1/api/classes', { headers })).json()).data;
  const cls = classes.find(item => item.name === 'QA Class 0');
  const subjects = (await (await request.get('/v1/api/subjects', { headers })).json()).data;
  identity = { classId: cls._id, academicYearId: cls.academicYearId._id, subjectId: subjects.find(item => item.code === 'MATH')._id, semester: 2 };
  pupils = (await (await request.get(`/v1/api/classes/${cls._id}/students`, { headers })).json()).data;
});
test.beforeEach(async ({ request }) => {
  for (const student of pupils) {
    const saved = await request.post('/v1/api/grades', { headers, data: { ...identity, studentId: student._id, scores: [{ type: 'ORAL', score: 5, weight: 1 }] } });
    expect(saved.status()).toBe(200);
  }
});
async function choose(page, label, name) {
  const dialog = page.getByRole('dialog');
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  await dialog.getByLabel(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: name }).click();
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}
async function openGrid(page) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('teacher0@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/grades');
  await page.getByRole('button', { name: 'Nhập / cập nhật điểm', exact: true }).click();
  await choose(page, 'Lớp', 'QA Class 0');
  await choose(page, 'Môn', 'QA Math');
  await choose(page, 'Học kỳ', 'Học kỳ II');
  await expect(page.getByRole('dialog').getByLabel('Miệng 1 — student 0', { exact: true })).toHaveValue('5');
  return page.getByRole('dialog');
}
const cell = (dialog, column, name = 'student 0') => dialog.getByLabel(`${column} — ${name}`, { exact: true });
async function paste(input, text) {
  await input.evaluate((element, value) => {
    const transfer = new DataTransfer(); transfer.setData('text/plain', value);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
  }, text);
}
for (const width of [360, 768, 1280]) {
  test(`class grid saves three oral scores, supports keyboard and fits at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 1000 });
    const dialog = await openGrid(page);
    await cell(dialog, 'Miệng 1').fill('6');
    await cell(dialog, 'Miệng 1').press('Tab');
    await expect(cell(dialog, 'Miệng 2')).toBeFocused();
    await cell(dialog, 'Miệng 2').fill('8');
    await cell(dialog, 'Miệng 2').press('Enter');
    // Roster is ordered by student code/name; vertical movement stays in the same column.
    await expect(dialog.locator('.grade-entry-table input:focus')).toHaveAttribute('aria-label', /Miệng 2/);
    await cell(dialog, 'Miệng 3').fill('10');
    await cell(dialog, '15 phút').fill('7');
    await cell(dialog, 'Giữa kỳ').fill('8');
    await cell(dialog, 'Cuối kỳ').fill('9');
    await expect(dialog.getByRole('row').filter({ hasText: 'student 0' }).locator('.grade-average')).toHaveText('8,22');
    const saved = page.waitForResponse(r => r.url().endsWith('/v1/api/grades') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Lưu 1 học sinh', exact: true }).click();
    const result = await saved;
    expect(result.status()).toBe(200);
    expect((await result.json()).data.scores.filter(item => item.type === 'ORAL')).toHaveLength(3);
    await expect(dialog.getByText('Đã lưu', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Tải lại bảng', exact: true }).click();
    await expect(cell(dialog, 'Miệng 3')).toHaveValue('10');
    const grades = (await (await request.get('/v1/api/grades', { headers, params: identity })).json()).data;
    expect(grades.find(item => item.studentId.name === 'student 0').average).toBe(8.22);
    expect(grades.find(item => item.studentId.name === 'peer 0').scores).toHaveLength(1);
    await expect(dialog.getByRole('columnheader', { name: /Miệng/ })).toHaveCount(3);
    const bounds = await dialog.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
    const issues = await page.evaluate(async () => (await window.axe.run('.ant-modal-content', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(item => ({ id: item.id, nodes: item.nodes.map(n => n.target) })));
    expect(issues).toEqual([]);
    await page.screenshot({ path: `test-results/grade-grid-${width}.png`, fullPage: true });
  });
}
test('Excel paste changes multiple students, preserves zeros and refuses invalid cells', async ({ page }) => {
  const dialog = await openGrid(page);
  const first = dialog.locator('.grade-entry-table tbody tr').first();
  await paste(first.locator('input').first(), '0\t8,5\t10\n7\t8\t9\n');
  await expect(first.locator('input').nth(0)).toHaveValue('0');
  await expect(first.locator('input').nth(1)).toHaveValue('8,5');
  await expect(dialog.getByRole('button', { name: 'Lưu 2 học sinh', exact: true })).toBeEnabled();
  await paste(first.locator('input').first(), '8\t11');
  await expect(page.getByText(/Vùng dán có điểm không hợp lệ/)).toBeVisible();
  await expect(first.locator('input').first()).toHaveValue('0');
  await first.locator('input').first().fill('11');
  await expect(first.locator('input').first()).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByRole('button', { name: 'Lưu 2 học sinh', exact: true })).toBeDisabled();
  await first.locator('input').first().fill('0');
  await dialog.getByRole('button', { name: 'Lưu 2 học sinh', exact: true }).click();
  await expect(dialog.getByText('Đã lưu', { exact: true })).toHaveCount(2);
});
test('partial save keeps failed edits and does not resubmit successful students', async ({ page }) => {
  const dialog = await openGrid(page);
  await cell(dialog, 'Miệng 2').fill('8');
  await cell(dialog, 'Miệng 2', 'peer 0').fill('7');
  let requests = 0;
  await page.route('**/v1/api/grades', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    requests++;
    if (route.request().postDataJSON().studentId === pupils.find(item => item.name === 'peer 0')._id) return route.fulfill({ status: 503, json: { EC: 1, EM: 'QA save unavailable' } });
    return route.continue();
  });
  await dialog.getByRole('button', { name: 'Lưu 2 học sinh', exact: true }).click();
  await expect(dialog.getByText('QA save unavailable', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Đã lưu', { exact: true })).toHaveCount(1);
  await expect(cell(dialog, 'Miệng 2', 'peer 0')).toHaveValue('7');
  expect(requests).toBe(2);
  await page.unroute('**/v1/api/grades');
  await dialog.getByRole('button', { name: 'Lưu 1 học sinh', exact: true }).click();
  await expect(dialog.getByText('Đã lưu', { exact: true })).toHaveCount(2);
});
test('dirty close asks before discarding; server conflict preserves unsaved cells', async ({ page, request }) => {
  const dialog = await openGrid(page);
  await cell(dialog, 'Miệng 2').fill('8');
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(page.getByRole('dialog').last()).toContainText('Đóng bảng và bỏ thay đổi chưa lưu?');
  await page.getByRole('button', { name: 'Tiếp tục nhập', exact: true }).click();
  const studentId = pupils.find(item => item.name === 'student 0')._id;
  await request.post('/v1/api/grades', { headers, data: { ...identity, studentId, scores: [{ type: 'ORAL', score: 9, weight: 1 }] } });
  await dialog.getByRole('button', { name: 'Lưu 1 học sinh', exact: true }).click();
  await expect(dialog.getByText(/Bảng điểm đã thay đổi/)).toBeVisible();
  await expect(cell(dialog, 'Miệng 2')).toHaveValue('8');
  await dialog.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
  await page.getByRole('button', { name: 'Hoàn tác', exact: true }).last().click();
  await dialog.getByRole('button', { name: 'Tải lại bảng', exact: true }).click();
  await expect(cell(dialog, 'Miệng 1')).toHaveValue('9');
});
test('an empty first oral column remains empty after saving the second column and reloading', async ({ page }) => {
  const dialog = await openGrid(page);
  await cell(dialog, 'Miệng 1').fill('');
  await cell(dialog, 'Miệng 2').fill('8,5');
  await dialog.getByRole('button', { name: 'Lưu 1 học sinh', exact: true }).click();
  await expect(dialog.getByText('Đã lưu', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Tải lại bảng', exact: true }).click();
  await expect(cell(dialog, 'Miệng 1')).toHaveValue('');
  await expect(cell(dialog, 'Miệng 2')).toHaveValue('8,5');
  await expect(cell(dialog, 'Miệng 3')).toHaveValue('');
});
test('a failed grade lookup cannot turn saved grades into an editable empty sheet', async ({ page }) => {
  const dialog = await openGrid(page);
  await page.route('**/v1/api/grades?*', route => route.fulfill({ status: 503, json: { EC: 1, EM: 'QA grade lookup unavailable' } }));
  await dialog.getByRole('button', { name: 'Tải lại bảng', exact: true }).click();
  await expect(dialog.getByText(/Không tải được danh sách học sinh hoặc điểm/)).toBeVisible();
  await expect(dialog.locator('.grade-entry-table input')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeDisabled();
});
