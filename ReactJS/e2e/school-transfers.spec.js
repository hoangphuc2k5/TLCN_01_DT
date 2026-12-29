import { test, expect } from '@playwright/test';

const login = async (page, email, path = '/users?tab=school-transfers') => {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto(path);
  if (path.includes('school-transfers')) {
    await expect(page.getByRole('tab', { name: 'Chuyển trường', exact: true })).toHaveAttribute('aria-selected', 'true');
  }
};

const transferTable = page => page.getByRole('tabpanel', { name: 'Chuyển trường', exact: true });
const dropdownOption = (page, name) => page.locator('.ant-select-dropdown:visible')
  .last().getByText(name, { exact: typeof name === 'string' }).last();
const selectOption = async (page, label, option) => {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(label, { exact: true }).and(dialog.getByRole('combobox')).press('ArrowDown');
  await dropdownOption(page, option).click();
};
const headersFor = async page => ({
  authorization: `Bearer ${await page.evaluate(() => localStorage.getItem('access_token'))}`,
});
const capture = async (page, testInfo, name) => {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true });
  await testInfo.attach(name, { path, contentType: 'image/png' });
};

test('destination principal reviews academics, accepts without a class, then places the student', async ({ browser }, testInfo) => {
  test.setTimeout(60000);
  const sourceContext = await browser.newContext();
  const destinationContext = await browser.newContext();
  const source = await sourceContext.newPage();
  const destination = await destinationContext.newPage();
  try {
    await login(source, 'admin0@test.invalid');
    await login(destination, 'admin1@test.invalid');
    await source.getByRole('button', { name: 'Tạo yêu cầu chuyển trường', exact: true }).click();
    let dialog = source.getByRole('dialog');
    await expect(dialog.getByLabel('Trường đến', { exact: true })).toBeDisabled();
    const search = dialog.getByLabel('Tìm học sinh', { exact: true });
    await search.fill('QA-TR0');
    await search.press('Enter');
    await dialog.getByRole('checkbox', { name: 'Chọn transfer 0', exact: true }).check();
    await selectOption(source, 'Trường đến', /QA School 1/);
    await dialog.getByLabel('Ngày dự kiến chuyển', { exact: true }).fill('01/11/2026');
    await dialog.getByLabel('Ngày dự kiến chuyển', { exact: true }).press('Enter');
    await dialog.getByLabel('Lý do', { exact: true }).fill('Gia đình chuyển nơi ở');
    await dialog.getByRole('button', { name: 'Xem trước', exact: true }).click();
    await expect(dialog).toContainText('1 hồ sơ · 1 hợp lệ · 0 không hợp lệ');
    await capture(source, testInfo, 'xem-truoc-gui-ho-so');
    await dialog.getByRole('button', { name: 'Gửi hồ sơ', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    const row = transferTable(source).getByRole('row').filter({ hasText: 'transfer 0' });
    await expect(row).toContainText('Chờ tiếp nhận');
    const destinationBell = destination.getByRole('button', { name: 'Thông báo', exact: true });
    await expect(destinationBell).toHaveAttribute('title', '1 thông báo chưa đọc');
    await destinationBell.click();
    await expect(destination.getByText(/QA School 0 đề nghị chuyển học sinh transfer 0/)).toBeVisible();
    await destination.getByRole('button', { name: /Yêu cầu tiếp nhận học sinh chuyển trường/ }).click();
    await expect(destination).toHaveURL(/\/users\?tab=school-transfers&transferId=/);
    await expect(destinationBell).toHaveAttribute('title', 'Thông báo');
    await expect(destination.getByRole('tab', { name: 'Chuyển trường', exact: true })).toHaveAttribute('aria-selected', 'true');
    const incoming = transferTable(destination).getByRole('row').filter({ hasText: 'transfer 0' });
    await expect(incoming.getByRole('button', { name: 'Duyệt chuyển đi', exact: true })).toHaveCount(0);
    await expect(destination.getByRole('dialog')).toContainText('Điểm bàn giao');
    await expect(destination.getByRole('dialog')).toContainText('QA Math');
    await capture(destination, testInfo, 'hieu-truong-xem-ho-so');
    await destination.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await incoming.getByRole('button', { name: 'Bắt đầu xử lý', exact: true }).click();
    await destination.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(incoming).toContainText('Đang xử lý');
    await incoming.getByRole('button', { name: 'Tiếp nhận', exact: true }).click();
    dialog = destination.getByRole('dialog');
    await selectOption(destination, 'Năm học tiếp nhận', '2026-2027');
    await selectOption(destination, 'Khối tiếp nhận', 'Khối 10');
    await dialog.getByRole('button', { name: 'Xem trước', exact: true }).click();
    await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(incoming).toContainText('Đã tiếp nhận');
    const destinationHeaders = await headersFor(destination);
    const lookup = async () => {
      const result = await destination.request.get('/v1/api/users/directory?role=STUDENT&q=transfer0', { headers: destinationHeaders });
      expect(result.ok()).toBe(true);
      return (await result.json()).data.find(student => student.email === 'transfer0@test.invalid');
    };
    expect((await lookup()).classId).toBeFalsy();
    const sourceBell = source.getByRole('button', { name: 'Thông báo', exact: true });
    await expect(sourceBell).toHaveAttribute('title', '1 thông báo chưa đọc');
    await sourceBell.click();
    await source.getByRole('button', { name: /Học sinh chuyển trường đã được tiếp nhận/ }).click();
    await expect(source.getByRole('dialog')).toContainText('Đã tiếp nhận');
    await source.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await expect(sourceBell).toHaveAttribute('title', 'Thông báo');
    await expect(row).toContainText('Đã tiếp nhận');
    await incoming.getByRole('button', { name: 'Phân lớp', exact: true }).click();
    dialog = destination.getByRole('dialog');
    await selectOption(destination, 'Lớp tiếp nhận', 'QA Class 1');
    await dialog.getByRole('button', { name: 'Xem trước', exact: true }).click();
    await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    expect((await lookup()).classId).toBeTruthy();
    await capture(destination, testInfo, 'da-tiep-nhan-va-phan-lop');
    const remaining = await (await source.request.get('/v1/api/users?role=STUDENT', { headers: await headersFor(source) })).json();
    expect(remaining.EC).toBe(0);
    expect(remaining.data.some(student => student.email === 'transfer0@test.invalid')).toBe(false);
  } finally {
    await Promise.allSettled([sourceContext.close(), destinationContext.close()]);
  }
});

test('cluster admin sees matching destinations and can clear the student selection', async ({ page }) => {
  await login(page, 'clusteradmin@test.invalid');
  await page.getByRole('button', { name: 'Tạo yêu cầu chuyển trường', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await selectOption(page, 'Trường đi', /QA School 0/);
  const search = dialog.getByLabel('Tìm học sinh', { exact: true });
  await search.fill('QA-ST0');
  await search.press('Enter');
  await dialog.getByRole('checkbox', { name: 'Chọn student 0', exact: true }).check();
  await dialog.getByLabel('Trường đến', { exact: true }).click();
  await expect(dropdownOption(page, /QA School 0/)).toHaveCount(0);
  await dropdownOption(page, /QA School 1/).click();
  await dialog.getByRole('checkbox', { name: 'Chọn student 0', exact: true }).uncheck();
  await expect(dialog.getByLabel('Trường đến', { exact: true })).toBeDisabled();
});

test('bulk preview excludes a level mismatch and the principal can reject and accept in batches', async ({ browser }, testInfo) => {
  test.setTimeout(90000);
  const sourceContext = await browser.newContext();
  const destinationContext = await browser.newContext();
  const source = await sourceContext.newPage();
  const destination = await destinationContext.newPage();
  const temporaryClasses = [];
  const pupils = [];
  const highSchoolNames = ['QA Transfer Alpha', 'QA Transfer Beta'];
  let headers;
  let destinationHeaders;
  try {
    await login(source, 'admin0@test.invalid');
    await login(destination, 'admin1@test.invalid');
    headers = await headersFor(source);
    destinationHeaders = await headersFor(destination);
    const classes = await source.request.get('/v1/api/classes', { headers });
    const existing = (await classes.json()).data.find(row => row.name === 'QA Class 0');
    for (const [name, gradeLevel] of [['QA Primary Transfer', 5], ['QA Secondary Transfer', 9]]) {
      const created = await source.request.post('/v1/api/classes', {
        headers, data: { name, gradeLevel, academicYearId: existing.academicYearId._id },
      });
      expect(created.ok()).toBe(true);
      temporaryClasses.push((await created.json()).data._id);
    }
    const [primaryClassId, secondaryClassId] = temporaryClasses;
    const roster = [[highSchoolNames[0], existing._id], [highSchoolNames[1], secondaryClassId], ['QA Primary Pupil', primaryClassId]];
    for (const [name, classId] of roster) {
      const created = await source.request.post('/v1/api/users', {
        headers, data: {
          name, email: `${name.toLowerCase().replaceAll(' ', '-')}@test.invalid`, role: 'STUDENT',
          classId, password: 'Phase0@TransferTest123',
        },
      });
      expect(created.ok()).toBe(true);
      pupils.push((await created.json()).data);
    }

    await source.getByRole('button', { name: 'Tạo yêu cầu chuyển trường', exact: true }).click();
    let dialog = source.getByRole('dialog');
    for (const { name } of pupils) {
      await dialog.getByRole('checkbox', { name: `Chọn ${name}`, exact: true }).check();
    }
    await selectOption(source, 'Trường đến', /QA School 1/);
    await selectOption(source, 'Cấp học tiếp nhận', 'THPT');
    await dialog.getByLabel('Ngày dự kiến chuyển', { exact: true }).fill('01/11/2026');
    await dialog.getByLabel('Ngày dự kiến chuyển', { exact: true }).press('Enter');
    await dialog.getByLabel('Lý do', { exact: true }).fill('Gia đình đề nghị chuyển trường');
    await dialog.getByRole('button', { name: 'Xem trước', exact: true }).click();
    await expect(dialog).toContainText('3 hồ sơ · 2 hợp lệ · 1 không hợp lệ');
    await expect(dialog.getByRole('row').filter({ hasText: 'QA Primary Pupil' })).toContainText('Không thể chuyển vượt cấp học');
    await capture(source, testInfo, 'xem-truoc-chuyen-hang-loat');
    await dialog.getByRole('button', { name: 'Gửi hồ sơ', exact: true }).click();
    await expect(dialog).not.toBeVisible();

    await destination.reload();
    const inbox = transferTable(destination);
    for (const name of highSchoolNames) {
      await inbox.getByRole('checkbox', { name: `Chọn hồ sơ ${name}`, exact: true }).check();
    }
    await expect(inbox.getByRole('row').filter({ hasText: 'QA Primary Pupil' })).toHaveCount(0);
    await inbox.getByRole('button', { name: 'Từ chối hồ sơ đã chọn', exact: true }).click();
    dialog = destination.getByRole('dialog');
    await dialog.getByLabel('Lý do', { exact: true }).fill('Gia đình đã rút đề nghị');
    await dialog.getByRole('button', { name: 'Xem trước', exact: true }).click();
    await expect(dialog).toContainText('2 hồ sơ · 2 hợp lệ · 0 không hợp lệ');
    await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    for (const name of highSchoolNames) {
      await expect(inbox.getByRole('row').filter({ hasText: name })).toContainText('Đã từ chối');
    }
    await destination.setViewportSize({ width: 390, height: 844 });
    await capture(destination, testInfo, 'trang-thai-tu-choi-tren-dien-thoai');
    await destination.setViewportSize({ width: 1440, height: 1000 });

    const schools = await source.request.get('/v1/api/school-transfers/schools', { headers });
    const toSchool = (await schools.json()).data.find(school => school.code === 'QA1');
    for (const [name, toEducationLevel] of [[highSchoolNames[0], 'HIGH'], [highSchoolNames[1], 'SECONDARY']]) {
      const submitted = await source.request.post('/v1/api/school-transfers', {
        headers, data: {
          studentId: pupils.find(pupil => pupil.name === name)._id,
          toSchoolId: toSchool._id, toEducationLevel, requestedDate: '2026-11-01', reason: 'Gia đình nộp hồ sơ mới',
        },
      });
      expect(submitted.ok()).toBe(true);
    }
    await destination.reload();
    const pending = inbox.getByRole('row').filter({ hasText: 'Chờ tiếp nhận' });
    for (const name of highSchoolNames) {
      await pending.getByRole('checkbox', { name: `Chọn hồ sơ ${name}`, exact: true }).check();
    }
    await inbox.getByRole('button', { name: 'Tiếp nhận hồ sơ đã chọn', exact: true }).click();
    dialog = destination.getByRole('dialog');
    await selectOption(destination, 'Cấp học tiếp nhận', 'THPT');
    await selectOption(destination, 'Năm học tiếp nhận', '2026-2027');
    await selectOption(destination, 'Khối tiếp nhận', 'Khối 10');
    await selectOption(destination, 'Lớp tiếp nhận', 'QA Class 1');
    await dialog.getByRole('button', { name: 'Xem trước', exact: true }).click();
    await expect(dialog).toContainText('2 hồ sơ · 2 hợp lệ · 0 không hợp lệ');
    await capture(destination, testInfo, 'xem-truoc-tiep-nhan-hang-loat');
    await dialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    for (const name of highSchoolNames) {
      await expect(inbox.getByRole('row').filter({ hasText: name }).filter({ hasText: 'Đã tiếp nhận' })).toBeVisible();
    }
    const promoted = inbox.getByRole('row').filter({ hasText: highSchoolNames[1] }).filter({ hasText: 'Đã tiếp nhận' });
    await promoted.getByRole('button', { name: 'Xem hồ sơ', exact: true }).click();
    await expect(dialog).toContainText('Cấp học dự kiến');
    await expect(dialog).toContainText('THCS');
  } finally {
    for (const { _id } of pupils) {
      const path = `/v1/api/users/${_id}`;
      const removed = await source.request.delete(path, { headers });
      if (removed.status() === 403) await destination.request.delete(path, { headers: destinationHeaders });
    }
    for (const classId of temporaryClasses) await source.request.delete(`/v1/api/classes/${classId}`, { headers });
    await Promise.allSettled([sourceContext.close(), destinationContext.close()]);
  }
});

test('school levels are configurable and filterable within a cluster', async ({ page }, testInfo) => {
  await login(page, 'superadmin@test.invalid', '/schools');
  const headers = await headersFor(page);
  const schoolName = 'QA Education Levels';
  let schoolId;
  try {
    await page.getByRole('button', { name: 'Thêm trường', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Mã', { exact: true }).fill('QA-LEVELS');
    await dialog.getByLabel('Subdomain', { exact: true }).fill('qa-levels');
    await dialog.getByLabel('Tên trường', { exact: true }).fill(schoolName);
    await selectOption(page, 'Cụm', 'QA Cluster');
    await selectOption(page, 'Cấp học', 'Tiểu học');
    await dropdownOption(page, 'THCS').click();
    await dialog.getByLabel('Cấp học', { exact: true }).press('Escape');
    const creation = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/v1/api/schools'));
    await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    const response = await creation;
    expect(response.ok()).toBe(true);
    schoolId = (await response.json()).data._id;
    await expect(dialog).not.toBeVisible();

    const row = page.getByRole('row').filter({ hasText: schoolName });
    await expect(row).toContainText('Tiểu học');
    await expect(row).toContainText('THCS');
    await page.getByRole('combobox', { name: 'Lọc theo cụm trường', exact: true }).press('ArrowDown');
    await dropdownOption(page, 'QA Cluster').click();
    await page.getByRole('combobox', { name: 'Lọc theo cấp học', exact: true }).press('ArrowDown');
    await dropdownOption(page, 'THPT').click();
    await expect(row).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Lọc theo cấp học', exact: true }).press('ArrowDown');
    await dropdownOption(page, 'THCS').click();
    await expect(row).toBeVisible();
    await capture(page, testInfo, 'loc-cap-hoc-trong-cum');
    await page.getByRole('combobox', { name: 'Lọc theo cấp học', exact: true }).press('Escape');
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
    await row.getByRole('button', { name: 'Sửa', exact: true }).click();
    await selectOption(page, 'Cấp học', 'THPT');
    await dialog.getByLabel('Cấp học', { exact: true }).press('Escape');
    await dialog.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(row).toContainText('THPT');
  } finally {
    if (schoolId) await page.request.delete(`/v1/api/schools/${schoolId}`, { headers });
  }
});
