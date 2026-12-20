import { test, expect } from '@playwright/test';
import axe from 'axe-core';

async function login(page, account = 'admin0') {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(account + '@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function scan(page) {
  await page.addScriptTag({ content: axe.source });
  return await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return result.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }));
  });
}

test('representative pages pass automated accessibility checks', async ({ page }) => {
  test.setTimeout(180000);
  await login(page);
  for (const route of ['/attendance', '/grades', '/classes', '/users', '/timetable']) {
    await page.goto(route);
    await page.locator('.app-route-content > *').first().waitFor();
    await page.waitForFunction(() => !document.querySelector('.ant-spin-spinning, .dashboard-loading'));
    await page.waitForTimeout(300);
    expect(await scan(page), route).toEqual([]);
  }
});

test('tabs, required selects and overflowing tables support keyboard access', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 360, height: 800 });
  await login(page);
  await page.goto('/attendance');
  const classSelect = page.getByRole('combobox', { name: /Lớp/ });
  await expect(classSelect).toHaveAttribute('aria-required', 'true');
  await expect(page.locator('.ant-select[aria-required]')).toHaveCount(0);
  await page.goto('/classes');
  const tabs = page.getByRole('tablist');
  await expect(tabs).toBeVisible();
  await expect(tabs.locator('button')).toHaveCount(0);
  const first = tabs.getByRole('tab').first();
  await first.focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab').nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(tabs.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.goto('/users');
  const region = page.locator('[data-keyboard-scroll]').first();
  await expect(region).toBeVisible();
  await region.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => region.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
});

test('Google login loads only when configured and handles script failure', async ({ page }) => {
  const requests = [];
  page.on('request', request => { if (request.url().startsWith('https://accounts.google.com/')) requests.push(request.url()); });
  await page.goto('/login');
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  expect(requests).toEqual([]);
  await page.route('**/v1/api/auth/config', route => route.fulfill({
    json: { EC: 0, data: { appName: 'EduMoet', googleClientId: 'test-client', allowPasswordLogin: true } },
  }));
  await page.route('https://accounts.google.com/gsi/client', route => route.abort());
  await page.reload();
  await expect(page.getByText('Chưa thể đăng nhập bằng Google')).toBeVisible();
  expect(requests.length).toBeGreaterThan(0);
});

test('configured Google login initializes its button', async ({ page }) => {
  await page.route('**/v1/api/auth/config', route => route.fulfill({
    json: { EC: 0, data: { appName: 'EduMoet', googleClientId: 'test-client', allowPasswordLogin: true } },
  }));
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
    contentType: 'text/javascript',
    body: "window.google = { accounts: { id: { initialize: function(config) { window.testGoogleClient = config.client_id; }, renderButton: function(el) { el.textContent = 'Google test button'; } } } };",
  }));
  await page.goto('/login');
  await expect(page.getByText('Google test button')).toBeVisible();
  expect(await page.evaluate(() => window.testGoogleClient)).toBe('test-client');
});

test('class and assignment dialogs remain accessible when opened', async ({ page }) => {
  test.setTimeout(120000);
  await login(page);
  await page.goto('/classes');
  await page.getByRole('button', { name: 'Thêm lớp' }).click();
  await expect(page.getByRole('dialog', { name: 'Thêm lớp' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(await scan(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Thêm lớp' })).toBeHidden();
  await login(page, 'teacher0');
  await page.goto('/assignments');
  await page.getByRole('button', { name: 'Giao bài tập' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(300);
  expect(await scan(page)).toEqual([]);
});

test('public login and admission forms pass automated accessibility checks', async ({ page }) => {
  test.setTimeout(120000);
  for (const route of ['/login', '/admissions/apply']) {
    await page.goto(route);
    await expect(page.getByRole('main').or(page.getByLabel('Email', { exact: true })).first()).toBeVisible();
    await page.waitForTimeout(300);
    expect(await scan(page), route).toEqual([]);
  }
});

test('navigation links have usable targets and valid descriptions', async ({ page }) => {
  await login(page);
  const link = page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Tổng quan' });
  await expect(link).toBeVisible();
  const bounds = await link.boundingBox();
  expect(bounds.height).toBeGreaterThanOrEqual(24);
  await expect.poll(() => page.locator('.ant-menu-item[aria-describedby]').evaluateAll(items =>
    items.every(item => item.getAttribute('aria-describedby').split(/\s+/).every(id => document.getElementById(id)))
  )).toBe(true);
});

test('schedule tabs respect the current role permissions', async ({ page }) => {
  const requests = [];
  page.on('request', request => { if (request.url().includes('/timetables/schedule')) requests.push(request.url()); });
  await login(page, 'clusteradmin');
  await page.goto('/timetable');
  await expect(page.getByRole('tab', { name: 'Lịch định kỳ' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Lịch theo tuần' })).toHaveCount(0);
  expect(requests).toEqual([]);
});
