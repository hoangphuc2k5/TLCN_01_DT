import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';

async function openImport(page) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('teacher0@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/exams');
  await page.getByRole('button', { name: /Import đề thi \(Excel\)/ }).click();
  return page.getByRole('dialog');
}

async function choose(page, dialog, label, option) {
  await dialog.getByLabel(label, { exact: true })
    .locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  await page.locator('.ant-select-item-option').filter({ hasText: option }).last().click();
}

for (const width of [360, 768, 1280]) {
  test(`teacher imports an exam with class, subject and duration at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const dialog = await openImport(page);
    let requests = 0;
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/v1/api/import/exams') requests += 1;
    });

    const downloadPromise = page.waitForEvent('download');
    await dialog.getByRole('button', { name: /Tải file mẫu/ }).click();
    const download = await downloadPromise;
    const workbook = { name: 'exam-import.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: await fs.readFile(await download.path()) };
    await expect(dialog.getByRole('button', { name: /Chọn file để import/ })).toBeEnabled();
    await dialog.locator('input[type="file"]').setInputFiles(workbook);
    await expect(dialog.getByText('Vui lòng chọn lớp được phân công', { exact: true })).toBeVisible();
    expect(requests).toBe(0);

    const title = `QA Excel import ${width} ${Date.now()}`;
    await dialog.getByLabel('Tên đề thi', { exact: true }).fill(title);
    if (width === 360) {
      const classInput = dialog.getByLabel('Lớp học', { exact: true });
      await classInput.focus();
      await classInput.fill('QA Class 0');
      await classInput.press('Enter');
      await expect(dialog.locator('.ant-select-selection-item').filter({ hasText: 'QA Class 0' })).toBeVisible();
    } else {
      await choose(page, dialog, 'Lớp học', 'QA Class 0');
    }
    await choose(page, dialog, 'Môn học', 'QA Math');
    await dialog.getByLabel('Thời gian (phút)', { exact: true }).fill('90');
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
    const uploadSize = await dialog.getByRole('button', { name: /Chọn file để import/ }).boundingBox();
    expect(uploadSize.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: `test-results/exam-import-${width}.png`, fullPage: true });
    const bounds = await dialog.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);

    const imported = page.waitForResponse(response => new URL(response.url()).pathname === '/v1/api/import/exams' && response.request().method() === 'POST');
    await dialog.locator('input[type="file"]').setInputFiles(workbook);
    const response = await imported;
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.EC).toBe(0);
    expect(body.data.success).toBe(3);
    expect(body.data.failed).toBe(0);
    expect(body.data.exam.title).toBe(title);
    expect(body.data.exam.durationMinutes).toBe(90);
    expect(body.data.exam.classId).toBeTruthy();
    expect(body.data.exam.subjectId).toBeTruthy();
    await expect(dialog.getByText('Thành công:')).toBeVisible();
    expect(requests).toBe(1);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    const row = page.getByRole('row').filter({ hasText: title });
    await expect(row).toBeVisible();
    await expect(row.getByText('QA Class 0', { exact: true })).toBeVisible();
    await expect(row.getByText('QA Math', { exact: true })).toBeVisible();
  });
}

test('teacher without classes gets an explanation and cannot upload an unassigned exam', async ({ page }) => {
  await page.route('**/v1/api/classes', route => route.fulfill({ json: { EC: 0, data: [] } }));
  const dialog = await openImport(page);
  await expect(dialog.getByText(/Bạn chưa có lớp được phân công/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Chọn file để import/ })).toBeDisabled();
});

test('failed class lookup is visible and blocks importing with missing class metadata', async ({ page }) => {
  await page.route('**/v1/api/classes', route => route.fulfill({ status: 503, json: { EC: 1, EM: 'Fixture lookup failure' } }));
  const dialog = await openImport(page);
  await expect(dialog.getByText('Không tải được danh sách lớp hoặc môn học. Vui lòng tải lại trang.', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Chọn file để import/ })).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Danh sách đề thi', exact: true })).toBeVisible();
});
