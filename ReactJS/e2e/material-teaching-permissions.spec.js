import { test, expect } from '@playwright/test';
import axe from 'axe-core';

const password = 'MaterialsDemo@Test123456!';
let headers, peerHeaders, assignedLiterature, materialsAccount, unassignedAccount;
test.beforeAll(async ({ request }, testInfo) => {
  const suffix = testInfo.workerIndex;
  materialsAccount = `materials-scope-${suffix}`;
  unassignedAccount = `materials-unassigned-${suffix}`;
  const admin = await request.post('/v1/api/auth/login', { data: { email: 'admin0@test.invalid', password: 'Phase0@Test123' } });
  headers = { Authorization: `Bearer ${(await admin.json()).data.access_token}` };
  const peer = await request.post('/v1/api/auth/login', { data: { email: 'teacher0@test.invalid', password: 'Phase0@Test123' } });
  peerHeaders = { Authorization: `Bearer ${(await peer.json()).data.access_token}` };
  const post = async (path, data) => {
    const response = await request.post(`/v1/api${path}`, { headers, data });
    const result = await response.json();
    expect(response.status(), result.EM).toBe(201);
    return result.data;
  };
  const teacher = await post('/users', { name: 'GV học liệu DEMO', email: `${materialsAccount}@test.invalid`, password, role: 'SUBJECT_TEACHER' });
  await post('/users', { name: 'GV học liệu chưa phân công', email: `${unassignedAccount}@test.invalid`, password, role: 'SUBJECT_TEACHER' });
  const classes = (await (await request.get('/v1/api/classes', { headers })).json()).data;
  const subjects = (await (await request.get('/v1/api/subjects', { headers })).json()).data;
  const literature = await post('/subjects', { name: 'QA Literature Materials', code: `LIT_MATERIAL_SCOPE_${suffix}`, gradeLevels: [10] });
  await post('/subjects', { name: 'QA Unassigned Biology', code: `BIO_MATERIAL_SCOPE_${suffix}`, gradeLevels: [10] });
  for (const [name, subjectId] of [['QA Class 0', literature._id], ['QA Transfer Class 0', subjects.find(s => s.code === 'MATH')._id]]) {
    const cls = classes.find(c => c.name === name);
    const assignment = await post('/assignments', { teacherId: teacher._id, classId: cls._id, subjectId, academicYearId: cls.academicYearId._id || cls.academicYearId });
    if (name === 'QA Class 0') assignedLiterature = assignment._id;
  }
});

async function login(page, account = materialsAccount) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/materials');
}
async function openDialog(page) {
  await page.getByRole('button', { name: 'Thêm học liệu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Thêm học liệu', exact: true });
  await expect(dialog.getByLabel('Tiêu đề', { exact: true })).toBeEnabled();
  return dialog;
}
async function options(page, dialog, label) {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  await dialog.getByLabel(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]').click();
  return page.locator('.ant-select-dropdown:visible .ant-select-item-option');
}
async function choose(page, dialog, label, text) {
  const items = await options(page, dialog, label);
  await items.filter({ hasText: text }).click();
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}
async function dismissOptions(page, dialog) {
  await dialog.getByLabel('Tiêu đề', { exact: true }).click();
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}

for (const width of [360, 768, 1280]) {
  test(`materials restrict subject choices and save private links and files at ${width}px`, async ({ page, request }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 1000 });
    await login(page);
    let dialog = await openDialog(page);
    const allSubjects = await options(page, dialog, 'Môn');
    await expect(allSubjects).toHaveCount(2);
    await expect(allSubjects.filter({ hasText: 'QA Literature Materials' })).toHaveCount(1);
    await expect(allSubjects.filter({ hasText: 'QA Math' })).toHaveCount(1);
    await expect(allSubjects.filter({ hasText: 'QA Unassigned Biology' })).toHaveCount(0);
    await dismissOptions(page, dialog);
    await choose(page, dialog, 'Lớp', 'QA Class 0');
    await expect(await options(page, dialog, 'Môn')).toHaveText(['QA Literature Materials']);
    await dismissOptions(page, dialog);
    await choose(page, dialog, 'Môn', 'QA Literature Materials');
    await choose(page, dialog, 'Lớp', 'QA Transfer Class 0');
    await expect(dialog.getByLabel('Môn', { exact: true })).toHaveValue('');
    await expect(await options(page, dialog, 'Môn')).toHaveText(['QA Math']);
    await dismissOptions(page, dialog);
    const classControl = dialog.getByLabel('Lớp', { exact: true }).locator('xpath=ancestor::div[contains(@class,"ant-select-single")]');
    await classControl.hover();
    await classControl.locator('.ant-select-clear').click();
    await dismissOptions(page, dialog);
    await choose(page, dialog, 'Môn', 'QA Literature Materials');
    await dialog.getByLabel('Tiêu đề', { exact: true }).fill(`Private subject link ${width}`);
    await dialog.getByLabel('URL tài liệu', { exact: true }).fill('https://example.invalid/private-material');
    await dialog.getByRole('switch').click();
    const linkSaved = page.waitForResponse(r => r.url().endsWith('/materials') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    const linkResponse = await linkSaved;
    expect(linkResponse.status()).toBe(201);
    const link = (await linkResponse.json()).data;
    expect(link.classId).toBe(null); expect(link.isShared).toBe(false);
    await expect(dialog).toBeHidden();
    dialog = await openDialog(page);
    await dialog.getByLabel('Tiêu đề', { exact: true }).fill(`Private scoped file ${width}`);
    await dialog.getByRole('radio', { name: 'Tải file lên', exact: true }).check();
    await dialog.getByLabel('Chọn file', { exact: true }).setInputFiles({ name: `tai-lieu-${width}.txt`, mimeType: 'text/plain', buffer: Buffer.from('Học liệu tổng hợp DEMO để kiểm tra phân quyền.', 'utf8') });
    await choose(page, dialog, 'Lớp', 'QA Class 0');
    await choose(page, dialog, 'Môn', 'QA Literature Materials');
    await dialog.getByRole('switch').click();
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })).violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })));
    expect(violations).toEqual([]);
    await page.screenshot({ path: `test-results/material-scope-${width}.png`, fullPage: true });
    const fileSaved = page.waitForResponse(r => r.url().endsWith('/materials/upload') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    const fileResponse = await fileSaved;
    expect(fileResponse.status()).toBe(201);
    const material = (await fileResponse.json()).data;
    expect(material.isShared).toBe(false); expect(material.classId).toBeTruthy();
    await expect(dialog).toBeHidden();
    expect((await request.get(`/v1/api/files/${material.fileAssetId}/download`, { headers: peerHeaders })).status()).toBe(404);
    const peerMaterials = (await (await request.get('/v1/api/materials', { headers: peerHeaders })).json()).data;
    expect(peerMaterials.some(m => [link._id, material._id].includes(m._id))).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('failed assignment lookup blocks save and does not offer broad subject choices', async ({ page }) => {
  await page.route('**/v1/api/assignments', route => route.fulfill({ json: { EC: -1 } }));
  await login(page);
  await page.getByRole('button', { name: 'Thêm học liệu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Thêm học liệu', exact: true });
  await expect(dialog.getByText('Không tải được phân công giảng dạy. Vui lòng tải lại trang.', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Lớp', { exact: true })).toBeDisabled();
  await expect(dialog.getByLabel('Môn', { exact: true })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Đồng ý', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
  await page.unroute('**/v1/api/assignments');
  const restored = await openDialog(page);
  await expect(restored.getByRole('button', { name: 'Đồng ý', exact: true })).toBeEnabled();
});

test('teacher without assignments has no class or subject options', async ({ page }) => {
  await login(page, unassignedAccount);
  const dialog = await openDialog(page);
  await expect(dialog.getByText('Bạn chưa có phân công giảng dạy. Liên hệ nhà trường để kiểm tra lớp, môn và năm học.', { exact: true })).toBeVisible();
  await expect(await options(page, dialog, 'Môn')).toHaveCount(0);
  await dismissOptions(page, dialog);
  await expect(await options(page, dialog, 'Lớp')).toHaveCount(0);
});

test('server rejects a subject assignment revoked while the material form is open', async ({ page, request }) => {
  await login(page);
  const dialog = await openDialog(page);
  await dialog.getByLabel('Tiêu đề', { exact: true }).fill('Revoked material subject');
  await choose(page, dialog, 'Môn', 'QA Literature Materials');
  expect((await request.delete(`/v1/api/assignments/${assignedLiterature}`, { headers })).status()).toBe(200);
  const rejected = page.waitForResponse(r => r.url().endsWith('/materials') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
  expect((await rejected).status()).toBe(403);
  await expect(dialog).toBeVisible();
  await expect(page.getByText('Không được phân công giảng dạy môn này', { exact: true })).toBeVisible();
});
