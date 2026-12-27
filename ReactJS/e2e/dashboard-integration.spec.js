import { test, expect } from '@playwright/test';

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('dashboard keeps its current chart and shows supplementary grade analytics', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-04T08:00:00Z'));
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
  await expect(page.getByText('Hôm nay chưa có dữ liệu', { exact: true })).toBeVisible();
  const panel = page.getByRole('region', { name: 'Thống kê bổ sung' });
  await expect(panel.getByRole('heading', { name: 'Thống kê học tập', exact: true })).toBeVisible();
  await expect(panel.getByText('7,5', { exact: true })).toBeVisible();
  await expect(panel.getByText('Khá — minh chứng tích hợp', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tổng quan', level: 1 })).toHaveCount(1);
});

test('teacher dashboard opens gradebook and attendance from their own shortcuts', async ({ page }) => {
  await login(page, 'teacher0');
  await page.getByRole('button', { name: /Bảng điểm.*Nhập \/ cập nhật điểm/ }).click();
  await expect(page).toHaveURL(/\/grades$/);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: /Buổi điểm danh.*Lớp được phân công/ }).click();
  await expect(page).toHaveURL(/\/attendance$/);
});

test('accountant opens the overdue list and requests the next filtered page', async ({ page, request }) => {
  const loginResponse = await request.post('/v1/api/auth/login', {
    data: { email: 'admin1@test.invalid', password: 'Phase0@Test123' },
  });
  expect(loginResponse.ok()).toBeTruthy();
  const { access_token: token } = (await loginResponse.json()).data;
  const headers = { Authorization: `Bearer ${token}` };
  const existing = await request.get('/v1/api/fees', { headers });
  expect(existing.ok()).toBeTruthy();
  const { studentId, academicYearId } = (await existing.json()).data[0];
  for (let index = 1; index <= 11; index += 1) {
    const response = await request.post('/v1/api/fees', {
      headers,
      data: {
        studentId: studentId._id,
        academicYearId: academicYearId._id,
        title: `QA Hóa đơn quá hạn ${index}`,
        amount: 100,
        dueDate: new Date(Date.now() - 86400000).toISOString(),
      },
    });
    expect(response.status()).toBe(201);
  }
  await login(page, 'accountant1');
  const overdueShortcut = page.getByRole('button', { name: /Hóa đơn quá hạn.*Cần ưu tiên rà soát/ });
  await overdueShortcut.click();
  await expect(page).toHaveURL(/\/fees\?status=OVERDUE$/);
  const lastInvoice = page.getByRole('cell', { name: 'QA Hóa đơn quá hạn 11', exact: true });
  await expect(lastInvoice).toBeVisible();
  const firstInvoice = page.getByRole('cell', { name: 'QA Hóa đơn quá hạn 1', exact: true });
  await expect(firstInvoice).toHaveCount(0);

  const pageTwoResponse = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/v1/api/fees' && url.searchParams.get('status') === 'OVERDUE'
      && url.searchParams.get('page') === '2';
  });
  await page.locator('.ant-pagination-next button').click();
  const response = await pageTwoResponse;
  expect(response.ok()).toBeTruthy();
  const listing = (await response.json()).data;
  expect(listing.page).toBe(2);
  expect(listing.rows.some(row => row.title === 'QA Hóa đơn quá hạn 11')).toBe(false);
  expect(listing.rows.every(row => row.status === 'OVERDUE')).toBe(true);
  await expect(firstInvoice).toBeVisible();
  await expect(lastInvoice).toHaveCount(0);
});

test('librarian dashboard applies the pending status on the facility list', async ({ page }) => {
  await login(page, 'librarian0');
  const filter = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === '/v1/api/facilities' && url.searchParams.get('status') === 'PENDING';
  });
  await page.locator('.dashboard-shortcuts').getByRole('button', { name: 'Yêu cầu chờ duyệt', exact: true }).click();
  await expect(page).toHaveURL(/\/facilities\?status=PENDING$/);
  await filter;
});

test('creator dashboard offers a shortcut within the role permissions', async ({ page }) => {
  await login(page, 'creator0');
  const shortcuts = page.getByRole('heading', { name: 'Truy cập nhanh' }).locator('..');
  await expect(shortcuts.getByRole('button', { name: 'Học liệu', exact: true })).toBeVisible();
  await expect(shortcuts.getByRole('button', { name: 'Điểm số', exact: true })).toHaveCount(0);
});

test('required learning material fields receive focus after an empty submission', async ({ page }) => {
  await login(page, 'creator0');
  await page.goto('/materials');
  await page.getByRole('button', { name: 'Thêm học liệu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Thêm học liệu' });
  await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
  const title = dialog.getByLabel('Tiêu đề', { exact: true });
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute('aria-invalid', 'true');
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
  await expect(shortcuts.getByRole('button', { name: 'Thời khóa biểu', exact: true })).toBeVisible();
  for (const name of ['Môn học', 'Giáo án']) {
    await expect(shortcuts.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
});
