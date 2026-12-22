import { test, expect } from '@playwright/test';

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('dashboard keeps its current chart and shows supplementary grade analytics', async ({ page }) => {
  await page.route('**/v1/api/dashboard', async route => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.data.analytics.grades = {
      average: 7.5, scoredCount: 3, sheetCount: 4,
      distribution: [{ label: 'Khá — minh chứng tích hợp', value: 3 }],
    };
    await route.fulfill({ response, json: payload });
  });
  await login(page, 'admin0');
  await expect(page.getByRole('img', { name: 'Biểu đồ tỷ lệ chuyên cần theo ngày' })).toBeVisible();
  const panel = page.getByRole('region', { name: 'Thống kê bổ sung' });
  await expect(panel.getByRole('heading', { name: 'Thống kê học tập', exact: true })).toBeVisible();
  await expect(panel.getByText('7,5', { exact: true })).toBeVisible();
  await expect(panel.getByText('Khá — minh chứng tích hợp', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tổng quan', level: 1 })).toHaveCount(1);
});

test('dashboard shortcuts obey customized permissions for an existing teacher role', async ({ page }) => {
  await page.route('**/v1/api/auth/login', async route => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.data.user.permissionEntries = [{ resource: 'classes', actions: ['view'] }];
    await route.fulfill({ response, json: payload });
  });
  await login(page, 'teacher0');
  const shortcuts = page.locator('.dashboard-shortcuts');
  await expect(shortcuts.getByRole('button', { name: 'Lớp phụ trách', exact: true })).toBeVisible();
  for (const name of ['Nhập điểm', 'Bài tập', 'Học liệu']) {
    await expect(shortcuts.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
});
