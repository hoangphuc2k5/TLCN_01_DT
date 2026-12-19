import { test, expect } from '@playwright/test';

test('a late unauthorized response from an old session cannot discard a newer login', async ({ page }) => {
  let releaseOld;
  let signalOldStarted;
  const oldStarted = new Promise(resolve => { signalOldStarted = resolve; });
  const oldResponseGate = new Promise(resolve => { releaseOld = resolve; });
  await page.addInitScript(() => localStorage.setItem('access_token', 'stale-fixture-token'));
  await page.route('**/v1/api/auth/me', async route => {
    if (route.request().headers().authorization === 'Bearer stale-fixture-token') {
      signalOldStarted();
      await oldResponseGate;
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ EC: 401, EM: 'Old session expired' }) });
    } else await route.continue();
  });
  try {
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await oldStarted;
    // Navigate within the SPA while its previous account lookup remains pending.
    await page.evaluate(() => {
      history.pushState({}, '', '/login');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await page.getByLabel('Email', { exact: true }).fill('student0@test.invalid');
    await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
    const login = page.waitForResponse(response => response.url().endsWith('/auth/login') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    const token = (await (await login).json()).data.access_token;
    await expect(page).toHaveURL(/\/dashboard$/);
    const stale = page.waitForResponse(response => response.url().endsWith('/auth/me') && response.status() === 401);
    releaseOld();
    await (await stale).finished();
    await page.getByRole('button', { name: 'Bài tập', exact: true }).click();
    await expect(page).toHaveURL(/\/assignments$/);
    await expect(page.getByText('QA Homework 0', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('access_token'))).toBe(token);
  } finally {
    releaseOld();
  }
});
