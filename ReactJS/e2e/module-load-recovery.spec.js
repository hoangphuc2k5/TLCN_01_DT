import { test, expect } from '@playwright/test';

test('a failed lazy exam editor import presents recovery and reloads the same creation page', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('teacher0@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // Reproduce the missing content-hashed chunk that can occur after a frontend rebuild.
  const editorModule = /\/(?:assets\/ExamBuilderModal-[^/]+\.js|src\/features\/exams\/ExamBuilderModal\.jsx)(?:\?.*)?$/;
  let blocked = false;
  await page.route(editorModule, async route => { blocked = true; await route.abort('failed'); });

  await page.goto('/courses');
  await page.getByRole('button', { name: /QA Math.*QA Class 0/ }).click();
  await page.locator('.ant-card').filter({ hasText: 'Nội dung chung' }).getByRole('button', { name: 'Thêm hoạt động' }).click();
  await page.getByRole('menuitem', { name: 'Bài kiểm tra', exact: true }).click();
  await expect(page).toHaveURL(/\/new\/exams$/);
  const creationUrl = page.url();
  await expect(page.getByRole('heading', { name: 'Không tải được nội dung' })).toBeVisible();
  expect(blocked).toBe(true);
  await expect(page.getByText('Unexpected Application Error!', { exact: false })).toHaveCount(0);

  await page.unroute(editorModule);
  await page.getByRole('button', { name: 'Tải lại trang', exact: true }).click();
  await expect(page).toHaveURL(creationUrl);
  await expect(page.getByLabel('Tiêu đề đề thi')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lưu nháp' })).toBeVisible();
});
