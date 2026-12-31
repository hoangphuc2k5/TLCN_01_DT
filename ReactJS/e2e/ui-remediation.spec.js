import { test, expect } from '@playwright/test';

const uiExpect = expect.configure({ timeout: 15000 });

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await uiExpect(page).toHaveURL(/\/dashboard$/);
}

test('dashboard chart and school scope remain readable at different widths', async ({ page }) => {
  test.setTimeout(120000);
  // Keep the September 1 attendance fixture in the dashboard's seven-day window.
  await page.clock.setFixedTime(new Date('2026-09-04T08:00:00Z'));
  await login(page, 'admin0');
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const chart = page.getByRole('img', { name: 'Biểu đồ tỷ lệ chuyên cần theo ngày' });
    await uiExpect(chart).toBeVisible();
    const ticks = await chart.locator('g > text[text-anchor="end"]').allTextContents();
    const values = ticks.map(text => Number(text.replace('%', '').replace(',', '.')));
    expect(values).toHaveLength(5);
    expect(values.every((value, index) => !index || value < values[index - 1])).toBe(true);
    const dimensions = await page.evaluate(() => {
      const scope = document.querySelector('.dashboard-scope-copy');
      return { document: document.documentElement.scrollWidth, scope: scope.clientWidth, content: scope.scrollWidth };
    });
    expect(dimensions.document).toBeLessThanOrEqual(width);
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.scope + 1);
  }
  await page.getByText('Xem số liệu chuyên cần theo ngày').click();
  await uiExpect(page.locator('.dashboard-trend-data dd').first()).toBeVisible();
});

test('login hides unavailable Google setup and exams have one page heading', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/login');
  await uiExpect(page.getByLabel('Email', { exact: true })).toHaveAttribute('placeholder', 'Nhập email của bạn');
  await expect(page.getByText('Google Sign-In chưa cấu hình')).toHaveCount(0);
  await login(page, 'admin0');
  await page.goto('/exams');
  await uiExpect(page.getByRole('heading', { name: 'Thi trực tuyến', level: 1 })).toHaveCount(1);
  await uiExpect(page.getByRole('heading', { name: 'Danh sách đề thi', level: 2 })).toBeVisible();
});

test('assignment tables support keyboard scrolling on mobile', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 360, height: 800 });
  await login(page, 'teacher0');
  await page.goto('/assignments');
  const region = page.getByRole('region', { name: 'Bảng bài tập' });
  await uiExpect(region).toBeVisible();
  await uiExpect(region).toHaveAttribute('tabindex', '0');
  await region.focus();
  await page.keyboard.press('ArrowRight');
  await uiExpect.poll(() => region.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
});

test('VNPay action text has sufficient contrast against white', async ({ page }) => {
  test.setTimeout(120000);
  await login(page, 'admin0');
  await page.goto('/fees');
  const action = page.getByRole('button', { name: 'Tắt VNPay' });
  await uiExpect(action).toBeVisible();
  const color = await action.evaluate(element => getComputedStyle(element).color.match(/[\d.]+/g).slice(0, 3).map(Number));
  const linear = color.map(channel => channel / 255).map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  expect(1.05 / (luminance + 0.05)).toBeGreaterThanOrEqual(4.5);
});
