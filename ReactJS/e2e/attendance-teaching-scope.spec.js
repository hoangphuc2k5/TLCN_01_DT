import { test, expect } from '@playwright/test';
import axe from 'axe-core';

test.use({ timezoneId: 'Asia/Ho_Chi_Minh' });

async function openAttendance(page) {
  await page.clock.setFixedTime(new Date('2026-09-07T01:00:00Z'));
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('teacher0@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/attendance');
}
async function options(page, label) {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  await page.getByLabel(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  const items = page.locator('.ant-select-dropdown:visible .ant-select-item-option');
  await expect(items.first()).toBeVisible();
  return items;
}

for (const width of [360, 768, 1280]) {
  test(`attendance follows assigned date, class, subject and period at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await openAttendance(page);
    const slot = page.getByRole('button', { name: 'Tiết 1: QA Math (QA Class 0)', exact: true });
    await expect(slot).toBeVisible();
    await expect(await options(page, 'Lớp')).toHaveText(['QA Class 0']);
    await page.keyboard.press('Escape');
    const session = page.waitForResponse(r => r.url().includes('/v1/api/attendance?') && r.request().method() === 'GET');
    await slot.click();
    const savedSession = (await (await session).json()).data.find(row => row.period === 1);
    await expect(page.getByText('Danh sách điểm danh (2 học sinh)', { exact: true })).toBeVisible();
    await expect(await options(page, 'Môn')).toHaveText(['QA Math']);
    await page.keyboard.press('Escape');
    await expect(await options(page, 'Tiết')).toHaveText(['Tiết 1']);
    await page.keyboard.press('Escape');
    const save = page.getByRole('button', { name: 'Lưu điểm danh', exact: true });
    await expect(page.getByRole('button', { name: 'Tất cả có mặt' })).toBeEnabled();
    if (savedSession) {
      await expect(page.getByRole('row').filter({ hasText: 'student 0' })).toContainText('Có mặt');
      await expect(save).toBeEnabled();
    } else {
      await expect(page.getByText('Chưa điểm danh', { exact: true })).toHaveCount(2);
      await expect(save).toBeDisabled();
    }
    await page.getByRole('button', { name: 'Tất cả có mặt', exact: true }).click();
    await expect(save).toBeEnabled();
    const response = page.waitForResponse(r => r.url().endsWith('/attendance') && r.request().method() === 'POST');
    await save.click();
    const saved = await response;
    expect(saved.status()).toBe(200);
    const confirmation = page.locator('.ant-message-success');
    await expect(confirmation).toBeVisible();
    const payload = saved.request().postDataJSON();
    expect(payload.date).toBe('2026-09-07');
    const denied = await page.evaluate(async data => {
      const response = await fetch('/v1/api/attendance', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('access_token')}` }, body: JSON.stringify({ ...data, period: 2 }) });
      return response.status;
    }, payload);
    expect(denied).toBe(403);
    // Audit the settled page after the save confirmation finishes animating.
    await expect(confirmation).toBeHidden({ timeout: 10_000 });
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })));
    expect(violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/attendance-scope-${width}.png`, fullPage: true });
    const date = page.getByLabel('Ngày', { exact: true });
    await date.click();
    await expect(page.locator('.ant-picker-cell[title="2026-09-08"]')).toHaveClass(/ant-picker-cell-disabled/);
    await date.fill('14/09/2026');
    await date.press('Enter');
    await expect(page.getByLabel('Lớp', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Môn', { exact: true })).toBeDisabled();
    await expect(page.getByLabel('Tiết', { exact: true })).toBeDisabled();
    await expect(save).toBeDisabled();
    await expect(page.getByText('Danh sách điểm danh (2 học sinh)', { exact: true })).toHaveCount(0);
  });
}

test('schedule failure blocks all teaching choices and supports retry', async ({ page }) => {
  await page.route('**/v1/api/timetables/schedule?**', route => route.fulfill({ json: { EC: -1, EM: 'Unavailable' } }));
  await openAttendance(page);
  await expect(page.getByText('Không tải được lịch dạy. Vui lòng thử lại.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Lớp', { exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Lưu điểm danh', exact: true })).toBeDisabled();
  await page.unroute('**/v1/api/timetables/schedule?**');
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tiết 1: QA Math (QA Class 0)', exact: true })).toBeVisible();
});

test('calendar loads the next month and enables only scheduled dates', async ({ page }) => {
  await openAttendance(page);
  await expect(page.getByRole('button', { name: 'Tiết 1: QA Math (QA Class 0)', exact: true })).toBeVisible();
  await page.getByLabel('Ngày', { exact: true }).click();
  await page.locator('.ant-picker-header-next-btn').click();
  const monday = page.locator('.ant-picker-cell[title="2026-10-05"]');
  await expect(monday).not.toHaveClass(/ant-picker-cell-disabled/);
  await expect(page.locator('.ant-picker-cell[title="2026-10-06"]')).toHaveClass(/ant-picker-cell-disabled/);
  await monday.click();
  await expect(page.getByLabel('Ngày', { exact: true })).toHaveValue('05/10/2026');
  await expect(page.getByRole('button', { name: 'Tiết 1: QA Math (QA Class 0)', exact: true })).toBeVisible();
});

test('no approved lesson or failed assignment lookup does not expose broad class and subject lists', async ({ page }) => {
  await page.route('**/v1/api/assignments', route => route.fulfill({ json: { EC: -1 } }));
  await openAttendance(page);
  await expect(page.getByRole('button', { name: 'Thử lại', exact: true })).toBeVisible();
  await expect(page.getByLabel('Lớp', { exact: true })).toBeDisabled();
  await page.unroute('**/v1/api/assignments');
  await page.route('**/v1/api/timetables/schedule?**', route => route.fulfill({ json: { EC: 0, data: [] } }));
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.getByText('Không có tiết dạy được phân công trong lịch đã duyệt. Chọn ngày khác trong lịch.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lưu điểm danh', exact: true })).toBeDisabled();
  await page.getByLabel('Lớp', { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await expect(page.locator('.ant-select-dropdown:visible .ant-select-item-option')).toHaveCount(0);
});
