import { test, expect } from '@playwright/test';

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('teacher records attendance and parent sees only their child status', async ({ browser, baseURL }) => {
  const teacherContext = await browser.newContext({ baseURL, timezoneId: 'UTC' });
  const parentContext = await browser.newContext({ baseURL, timezoneId: 'UTC' });
  const teacherPage = await teacherContext.newPage();
  const parentPage = await parentContext.newPage();
  let restoreAttendance;

  try {
    await teacherPage.clock.setFixedTime(new Date('2026-09-07T01:00:00Z'));
    await login(teacherPage, 'teacher0');
    await teacherPage.goto('/attendance');
    await expect(teacherPage.getByRole('button', { name: 'Tiết 1: QA Math (QA Class 0)' })).toBeVisible();

    await teacherPage.getByRole('combobox').nth(0).click();
    const classOption = teacherPage.locator('.ant-select-item-option:visible').filter({ hasText: 'QA Class 0' });
    await expect(classOption).toBeVisible();
    await classOption.click();
    await expect(teacherPage.getByText('Danh sách điểm danh (2 học sinh)', { exact: true })).toBeVisible();

    await teacherPage.getByRole('combobox').nth(1).click();
    const subjectOption = teacherPage.locator('.ant-select-item-option:visible').filter({ hasText: 'QA Math' });
    await expect(subjectOption).toBeVisible();
    await subjectOption.click();
    await teacherPage.getByLabel('Tiết', { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
    const history = teacherPage.waitForResponse(r => r.url().includes('/v1/api/attendance?') && r.request().method() === 'GET');
    await teacherPage.locator('.ant-select-item-option:visible').filter({ hasText: 'Tiết 1' }).click();
    expect((await history).status()).toBe(200);
    const studentRow = teacherPage.getByRole('row').filter({ hasText: 'student 0' });
    const peerRow = teacherPage.getByRole('row').filter({ hasText: 'peer 0' });
    await studentRow.getByRole('combobox').click();
    await teacherPage.getByText('Vắng không phép', { exact: true }).last().click();
    await peerRow.getByRole('combobox').click();
    await teacherPage.getByText('Có mặt', { exact: true }).last().click();

    const saveRequest = teacherPage.waitForRequest(r => r.url().endsWith('/v1/api/attendance') && r.method() === 'POST');
    const saved = teacherPage.waitForResponse(r => r.url().endsWith('/v1/api/attendance') && r.request().method() === 'POST');
    const saveButton = teacherPage.getByRole('button', { name: 'Lưu điểm danh', exact: true });
    await expect(saveButton).toBeEnabled();
    await saveButton.click();
    const saveResponse = await saved;
    const savePayload = (await saveRequest).postDataJSON();
    restoreAttendance = { classId: savePayload.classId, subjectId: savePayload.subjectId, studentIds: savePayload.records.map(record => record.studentId) };
    expect(saveResponse.status()).toBe(200);
    expect(savePayload.date).toBe('2026-09-07');

    await login(parentPage, 'parent0');
    const parentHistory = parentPage.waitForResponse(r => r.url().endsWith('/v1/api/attendance') && r.request().method() === 'GET');
    await parentPage.goto('/attendance');
    expect((await parentHistory).status()).toBe(200);

    const recordedRow = parentPage.getByRole('row').filter({ hasText: 'QA Class 0' }).filter({ hasText: '07/09/2026' });
    await expect(recordedRow).toHaveCount(1);
    await expect(recordedRow).toContainText('Vắng không phép');
    await recordedRow.getByRole('button', { name: 'Mở rộng dòng', exact: true }).click();
    await expect(parentPage.getByText('Buổi này không có ghi chú.')).toBeVisible();
    await expect(parentPage.getByRole('row').filter({ hasText: 'peer 0' })).toHaveCount(0);
  } finally {
    if (restoreAttendance) {
      await teacherPage.evaluate(async ({ classId, subjectId, studentIds }) => {
        const response = await fetch('/v1/api/attendance', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('access_token')}`,
          },
          body: JSON.stringify({
            classId,
            subjectId,
            date: '2026-09-07',
            period: 1,
            records: studentIds.map(studentId => ({ studentId, status: 'PRESENT' })),
          }),
        });
        if (!response.ok) throw new Error(`Fixture cleanup failed: ${response.status}`);
      }, restoreAttendance).catch(() => {});
    }
    await parentContext.close().catch(() => {});
    await teacherContext.close().catch(() => {});
  }
});
