import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';

test('staff can open the public form and download its QR code', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('admin0@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/admissions');
  await page.getByRole('button', { name: 'Trang đăng ký tuyển sinh' }).click();
  const dialog = page.getByRole('dialog', { name: 'Trang đăng ký tuyển sinh' });
  await expect(dialog.locator('canvas')).toBeVisible();

  const [publicPage] = await Promise.all([
    page.waitForEvent('popup'),
    dialog.getByRole('link', { name: 'Mở trang đăng ký' }).click(),
  ]);
  await expect(publicPage).toHaveURL(/\/admissions\/apply\?schoolCode=QA0$/);
  await expect(publicPage.getByLabel('Mã trường', { exact: true })).toHaveValue('QA0');
  await expect(publicPage.getByLabel('Mã trường', { exact: true })).not.toBeEditable();
  await expect(publicPage.getByLabel('Tên trường', { exact: true })).toHaveValue('QA School 0');
  await expect(publicPage.getByRole('button', { name: 'Nộp hồ sơ' })).toBeVisible();
  await publicPage.close();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Tải mã QR (PNG)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('edumoet-tuyen-sinh.png');
  expect(await download.failure()).toBeNull();
});

test('public applicant can submit and track an admission application', async ({ page }) => {
  await page.goto('/admissions/apply');
  await page.getByLabel('Mã trường', { exact: true }).fill('QA0');
  await page.getByLabel('Họ tên học sinh').fill('E2E Applicant');
  await page.getByLabel('Ngày sinh').fill('2012-05-10');
  await page.getByLabel('Họ tên phụ huynh').fill('E2E Guardian');
  await page.getByLabel('Số điện thoại').fill('0900000000');
  await page.getByLabel('Khối đăng ký').click();
  await page.getByRole('option', { name: 'Khối 7', exact: true }).click();
  const response = page.waitForResponse(r => r.url().includes('/v1/api/admissions/public') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Nộp hồ sơ', exact: true }).click();
  expect((await response).status()).toBe(201);
  await expect(page.getByText(/Mã tra cứu: ADM-/)).toBeVisible();
});

test('staff reviews an application and enrolls the student into a matching class', async ({ page }) => {
  const runId = randomUUID();
  const applicantName = 'E2E Enrollment Applicant ' + runId;
  const submitted = await page.request.post('/v1/api/admissions/public', { data: {
    schoolCode: 'QA0', applicantName, dateOfBirth: '2012-05-10',
    guardianName: 'E2E Guardian', guardianPhone: '0900000000', requestedGrade: 10,
  } });
  expect(submitted.status()).toBe(201);
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('admin0@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/admissions');
  const row = page.getByRole('row').filter({ hasText: applicantName });
  await row.getByRole('button', { name: 'Nhận học', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await row.getByRole('button', { name: 'Tạo tài khoản học sinh', exact: true }).click();
  await page.getByLabel('Email đăng nhập của học sinh', { exact: true }).fill('enrolled-' + runId + '@test.invalid');
  const enrollment = page.waitForResponse(response => response.url().endsWith('/enroll') && response.request().method() === 'POST');
  await page.getByRole('dialog').getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  const response = await enrollment;
  expect(response.status()).toBe(200);
  expect((await response.json()).data.student.classId).toBeTruthy();
  await expect(page.getByRole('dialog', { name: 'Đã tạo tài khoản học sinh', exact: true })).toBeVisible();
  await expect(row).toContainText('Đã tạo:');
});
