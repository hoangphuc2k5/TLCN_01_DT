import { test, expect } from '@playwright/test';

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(account + '@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('returning from an activity brings the student back to that item', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 560 });
  await login(page, 'student1');
  await page.goto('/courses');
  await page.getByRole('button', { name: /QA Math.*QA Class 1/ }).click();
  const activity = page.getByRole('button', { name: 'QA Homework 1', exact: true });

  await activity.click();
  await page.getByRole('link', { name: /QA Math · QA Class 1/ }).click();
  await expect(activity).toBeInViewport();
  await expect(activity).toBeFocused();

  await activity.click();
  await expect(page.getByRole('heading', { name: 'QA Homework 1', exact: true })).toBeVisible();
  await page.goBack();
  await expect(activity).toBeInViewport();
  await expect(activity).toBeFocused();
});

test('attendance and gradebook stay scoped to the selected course for teachers and families', async ({ browser, baseURL }) => {
  test.setTimeout(90000);
  const teacherContext = await browser.newContext({ baseURL, timezoneId: 'Asia/Ho_Chi_Minh' });
  const parentContext = await browser.newContext({ baseURL });
  const teacher = await teacherContext.newPage();
  const parent = await parentContext.newPage();
  try {
    await teacher.clock.setFixedTime(new Date('2026-09-07T01:00:00Z'));
    await login(teacher, 'teacher0');
    await teacher.goto('/courses');
    const loaded = teacher.waitForResponse(r => /\/v1\/api\/courses\/[a-f0-9]+$/.test(r.url()));
    await expect(teacher.getByRole('button', { name: /QA Math.*QA Class 0/ })).toBeVisible();
    await expect(teacher.getByText('Tổng hợp học vụ và nội dung dùng chung')).toHaveCount(0);
    await teacher.getByRole('button', { name: /QA Math.*QA Class 0/ }).click();
    const course = (await (await loaded).json()).data;
    const academicTools = teacher.locator('.course-academic-tools');
    await expect(academicTools.getByRole('button', { name: 'Điểm danh', exact: true })).toBeVisible();
    await expect(academicTools.getByRole('button', { name: 'Sổ điểm', exact: true })).toBeVisible();
    const desktopColumns = await academicTools.evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length);
    expect(desktopColumns).toBe(2);
    const attendanceRead = teacher.waitForResponse(r => r.url().includes('/v1/api/attendance?'));
    await teacher.getByRole('button', { name: 'Điểm danh', exact: true }).click();
    let dialog = teacher.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Tiết 1: QA Math (QA Class 0)', exact: true }).click();
    const historyQuery = new URL((await attendanceRead).url()).searchParams;
    expect(historyQuery.get('date')).toBe('2026-09-07');
    expect(historyQuery.get('classId')).toBe(course.classId);
    expect(historyQuery.get('subjectId')).toBe(course.subjectId);
    await expect(dialog.getByText('Lịch sử điểm danh', { exact: true })).toHaveCount(0);
    await expect(dialog.getByText('Danh sách điểm danh (2 học sinh)', { exact: true })).toBeVisible();
    await expect(dialog.getByLabel('Lớp', { exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Tất cả có mặt' }).click();
    const marked = teacher.waitForResponse(r => r.url().endsWith('/v1/api/attendance') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Lưu điểm danh' }).click();
    const attendance = await marked;
    expect(attendance.status()).toBe(200);
    expect(attendance.request().postDataJSON()).toMatchObject({ classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId });
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();

    await teacher.getByRole('button', { name: 'Sổ điểm', exact: true }).click();
    dialog = teacher.getByRole('dialog');
    await expect(dialog.getByRole('region', { name: 'Bảng nhập điểm học sinh' })).toBeVisible();
    await expect(dialog.getByLabel('Lớp', { exact: true })).toHaveCount(0);
    const input = dialog.getByLabel('Miệng 1 — student 0', { exact: true });
    const initial = await input.inputValue();
    const next = initial === '8' ? '9' : '8';
    await input.fill(next);
    const saved = teacher.waitForResponse(r => r.url().endsWith('/v1/api/grades') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Lưu 1 học sinh' }).click();
    const grade = await saved;
    expect(grade.status()).toBe(200);
    expect(grade.request().postDataJSON()).toMatchObject({ classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId, semester: 1 });
    await expect(dialog.getByText('Đã lưu', { exact: true })).toBeVisible();

    await login(parent, 'parent0');
    await parent.goto('/courses');
    await parent.getByRole('button', { name: /QA Math.*QA Class 0/ }).click();
    await parent.getByRole('button', { name: 'Sổ điểm', exact: true }).click();
    const parentGrades = parent.getByRole('dialog');
    await expect(parentGrades.getByRole('row').filter({ hasText: 'student 0' })).toContainText(next);
    await expect(parentGrades.getByRole('row').filter({ hasText: 'peer 0' })).toHaveCount(0);
    await expect(parentGrades.getByRole('button', { name: 'Nhập điểm trực tiếp' })).toHaveCount(0);
    await parentGrades.getByRole('button', { name: 'Close', exact: true }).click();
    await parent.getByRole('button', { name: 'Điểm danh', exact: true }).click();
    const parentAttendance = parent.getByRole('dialog');
    const parentSession = parentAttendance.getByRole('row').filter({ hasText: '07/09/2026' });
    await expect(parentSession).toContainText('Có mặt');
    await parentSession.getByRole('button', { name: 'Mở rộng dòng' }).click();
    await expect(parentAttendance.getByText('Buổi này không có ghi chú.')).toBeVisible();
    await expect(parentAttendance.getByRole('row').filter({ hasText: 'peer 0' })).toHaveCount(0);
    await expect(parentAttendance.getByRole('button', { name: 'Lưu điểm danh' })).toHaveCount(0);
  } finally {
    await teacherContext.close();
    await parentContext.close();
  }
});


test('teacher creates a question-based assignment on a page and student resumes marked questions', async ({ browser, baseURL }) => {
  test.setTimeout(120000);
  const teacherContext = await browser.newContext({ baseURL });
  const studentContext = await browser.newContext({ baseURL });
  const teacher = await teacherContext.newPage();
  const student = await studentContext.newPage();
  teacher.setDefaultTimeout(15000);
  student.setDefaultTimeout(15000);
  const title = 'QA Course Practice ' + Date.now();
  try {
    await login(teacher, 'teacher0');
    await teacher.goto('/courses');
    await teacher.getByRole('button', { name: /QA Math.*QA Class 0/ }).click();
    await expect(teacher).toHaveURL(/\/courses\/[a-f0-9]+$/);
    const courseUrl = teacher.url();
    await teacher.getByRole('button', { name: /Thêm chương/ }).click();
    const chapterDialog = teacher.getByRole('dialog');
    await chapterDialog.getByLabel('Tên chương / tuần').fill('Chương QA');
    await chapterDialog.getByRole('button').last().click();
    await teacher.locator('.ant-card').filter({ hasText: 'Chương QA' }).getByRole('button', { name: /Thêm hoạt động/ }).click();
    await teacher.getByRole('menuitem', { name: 'Bài tập câu hỏi', exact: true }).click();
    await expect(teacher).toHaveURL(/\/new\/practice$/);
    const builder = teacher.locator('.course-activity-page');
    await builder.getByLabel('Tiêu đề đề thi').fill(title);
    for (const prompt of ['2 + 2 bằng bao nhiêu?', 'Câu hỏi thứ hai?']) {
      await builder.getByLabel('Nội dung câu hỏi / câu dẫn').fill(prompt);
      await builder.getByLabel('Phương án A').fill('4');
      await builder.getByLabel('Phương án B').fill('5');
      await builder.getByRole('button', { name: /Thêm câu/ }).click();
    }
    await builder.getByRole('button', { name: 'Xem trước đề', exact: true }).click();
    await expect(builder.getByText('2 + 2 bằng bao nhiêu?', { exact: false }).last()).toBeVisible();
    await builder.getByRole('button', { name: 'Đóng xem trước' }).click();
    await expect(teacher.getByRole('dialog')).toHaveCount(0);
    const created = teacher.waitForResponse(response => response.url().endsWith('/v1/api/exams') && response.request().method() === 'POST');
    await builder.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
    expect((await created).status()).toBe(201);
    await expect(teacher).toHaveURL(/\/activity\/practice\/[a-f0-9]+$/);
    const details = teacher.locator('.course-activity-page');
    await expect(details.getByText('Chưa làm', { exact: true }).first()).toBeVisible();
    await details.getByRole('button', { name: 'Xem / sửa đề' }).click();
    await expect(details.getByLabel('Tiêu đề đề thi')).toHaveValue(title);
    await details.getByRole('button', { name: 'Hủy', exact: true }).click();
    await details.getByRole('button', { name: 'Mở đề', exact: true }).click();
    await expect(details.getByRole('button', { name: 'Công bố kết quả' })).toBeVisible();

    await login(student, 'student0');
    await student.goto('/courses');
    await student.getByRole('button', { name: /QA Math.*QA Class 0/ }).click();
    await student.getByRole('button', { name: title, exact: true }).click();
    await expect(student).toHaveURL(/\/activity\/practice\/[a-f0-9]+$/);
    await student.getByRole('button', { name: 'Làm bài', exact: true }).click();
    await expect(student).toHaveURL(/\/attempt\/[a-f0-9]+$/);
    const taking = student.locator('.exam-work-page');
    await expect(taking.getByRole('button', { name: 'Câu 1, Chưa làm', exact: true })).toBeVisible();
    await taking.getByRole('radio', { name: 'A. 4' }).check();
    await expect(taking.getByRole('button', { name: 'Câu 1, Đã làm', exact: true })).toBeVisible();
    await taking.getByRole('button', { name: 'Câu 2, Chưa làm', exact: true }).click();
    const saved = student.waitForResponse(response => response.url().endsWith('/draft') && response.request().method() === 'PATCH' && response.request().postDataJSON().markedQuestionIds?.length === 1);
    await taking.getByRole('button', { name: 'Đánh dấu xem lại' }).click();
    expect((await saved).status()).toBe(200);
    await expect(taking.getByText('Đã lưu bài', { exact: true })).toBeVisible();
    await student.reload();
    await expect(taking.getByRole('button', { name: 'Câu 1, Đã làm', exact: true })).toBeVisible();
    await expect(taking.getByRole('button', { name: 'Câu 2, Chưa làm, Đã đánh dấu', exact: true })).toBeVisible();
    for (const width of [360, 768, 1280]) {
      await student.setViewportSize({ width, height: 900 });
      await expect(taking.getByRole('button', { name: 'Câu 2, Chưa làm, Đã đánh dấu', exact: true })).toBeVisible();
      expect(await student.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
    await taking.getByRole('button', { name: 'Nộp bài', exact: true }).click();
    await student.route('**/v1/api/exam-attempts/*/submit', async route => {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.fulfill({ status: 502, json: { EC: -1, EM: 'Lost submission response' } });
    });
    await taking.getByRole('button', { name: 'Xác nhận nộp' }).click();
    await expect(student).toHaveURL(/\/activity\/practice\/[a-f0-9]+$/);
    await expect(student.getByText('Nộp bài thành công', { exact: false })).toBeVisible();
    await details.getByRole('button', { name: 'Làm mới' }).click();
    await expect(details.getByRole('row').filter({ hasText: 'student 0' })).toContainText('Đã nộp');
    await expect(details.getByText('Chưa làm', { exact: true }).first()).toBeVisible();
    await details.getByRole('button', { name: 'Công bố kết quả' }).click();
    await expect(details.getByRole('button', { name: 'Công bố kết quả' })).toHaveCount(0);
    await student.goto(courseUrl);
    await expect(student.locator('.course-activity').filter({ hasText: title })).toContainText('Đã có điểm');
  } finally {
    await teacherContext.close().catch(() => {});
    await studentContext.close().catch(() => {});
  }
});

test('file homework has dedicated teacher, student and submission pages', async ({ browser, baseURL }) => {
  test.setTimeout(60000);
  const teacherContext = await browser.newContext({ baseURL });
  const studentContext = await browser.newContext({ baseURL });
  const teacher = await teacherContext.newPage();
  const student = await studentContext.newPage();
  teacher.setDefaultTimeout(15000);
  student.setDefaultTimeout(15000);
  const title = 'QA Chapter File ' + Date.now();
  try {
    await login(teacher, 'teacher1');
    await teacher.goto('/courses');
    const loaded = teacher.waitForResponse(r => /\/v1\/api\/courses\/[a-f0-9]+$/.test(r.url()));
    await teacher.getByRole('button', { name: /QA Math.*QA Class 1/ }).click();
    const course = (await (await loaded).json()).data;
    // The locked course must work even when the general selector lists are still empty.
    await teacher.route(/\/v1\/api\/(classes|subjects|academic-years)(\?|$)/, route =>
      route.fulfill({ json: { EC: 0, data: [] } }));
    await teacher.locator('.ant-card').filter({ hasText: 'Nội dung chung' }).getByRole('button', { name: /Thêm hoạt động/ }).click();
    await teacher.getByRole('menuitem', { name: 'Bài tập nộp file', exact: true }).click();
    await expect(teacher).toHaveURL(/\/new\/assignments$/);
    const details = teacher.locator('.course-activity-page');
    await details.getByLabel('Tiêu đề', { exact: true }).fill(title);
    await details.getByLabel('Đề bài / hướng dẫn').fill('Nộp lời giải của em.');
    for (const [label, name] of [['Lớp', course.className], ['Môn', course.subjectName], ['Năm học', course.academicYearName]]) {
      const field = details.getByLabel(label, { exact: true });
      await expect(field).toBeDisabled();
      await expect(field.locator('xpath=ancestor::div[contains(@class,"ant-select-selector")]')).toContainText(name);
    }
    const created = teacher.waitForResponse(r => r.url().endsWith('/v1/api/homeworks') && r.request().method() === 'POST');
    await details.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    const saved = await created;
    expect(saved.status()).toBe(201);
    expect(saved.request().postDataJSON()).toMatchObject({
      classId: course.classId, subjectId: course.subjectId, academicYearId: course.academicYearId,
    });
    await expect(teacher).toHaveURL(/\/activity\/assignments\/[a-f0-9]+$/);
    await details.getByRole('button', { name: 'Mở bài', exact: true }).click();
    await expect(details.getByRole('button', { name: 'Đóng bài', exact: true })).toBeVisible();
    await expect(details.getByText('Chưa nộp', { exact: true }).first()).toBeVisible();

    await login(student, 'student1');
    await student.goto('/courses');
    await student.getByRole('button', { name: /QA Math.*QA Class 1/ }).click();
    await student.getByRole('button', { name: title, exact: true }).click();
    await expect(student.getByText('Nộp lời giải của em.', { exact: true })).toBeVisible();
    await student.getByRole('button', { name: 'Làm bài', exact: true }).click();
    await expect(student).toHaveURL(/\/work$/);
    await expect(student.getByRole('dialog')).toHaveCount(0);
    const submission = student.locator('.course-activity-page');
    await submission.getByLabel('Nội dung bài làm', { exact: true }).fill('Bài làm từ chương học');
    await submission.getByRole('button', { name: 'Nộp bài', exact: true }).click();
    await expect(student).toHaveURL(/\/activity\/assignments\/[a-f0-9]+$/);
    await expect(student.getByText('Đã nộp bài trực tuyến', { exact: false })).toBeVisible();
    await student.getByRole('button', { name: 'Xem bài đã nộp' }).click();
    const prior = student.getByRole('dialog', { name: 'Bài đã nộp' });
    await expect(prior.getByText('Bài làm từ chương học')).toBeVisible();
    await prior.getByRole('button', { name: 'Close' }).click();
    await student.getByRole('button', { name: 'Nộp lại bài', exact: true }).click();
    await expect(student.getByLabel('Nội dung bài làm', { exact: true })).toHaveValue('Bài làm từ chương học');
    await expect(student.getByText('Nộp lại sẽ thay thế nội dung văn bản của bài đã nộp.')).toBeVisible();
    await student.getByRole('button', { name: 'Hủy', exact: true }).click();

    await details.getByRole('button', { name: 'Làm mới', exact: true }).click();
    const row = details.getByRole('row').filter({ hasText: 'student 1' });
    await expect(row).toContainText('Đã nộp');
    await row.getByRole('button', { name: 'Chấm bài', exact: true }).click();
    const grading = teacher.getByRole('dialog', { name: /Chấm bài · student 1/ });
    await expect(grading.getByText('Bài làm từ chương học', { exact: true })).toBeVisible();
    const score = grading.getByLabel('Điểm', { exact: true });
    const gradeRequests = [];
    teacher.on('request', request => {
      if (request.method() === 'PATCH' && /\/assignment-submissions\/[^/]+\/grade$/.test(request.url())) gradeRequests.push(request);
    });
    for (const value of ['11', '-1']) {
      await score.fill(value);
      await grading.getByLabel('Nhận xét', { exact: true }).focus();
      await expect(score).toHaveValue(value);
      await grading.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect(grading.getByText('Nhập điểm từ 0 đến 10')).toBeVisible();
      expect(gradeRequests).toHaveLength(0);
    }
    await score.fill('8');
    await grading.getByLabel('Nhận xét', { exact: true }).fill('Đã chấm từ môn học.');
    await grading.getByRole('button', { name: 'Lưu', exact: true }).click();
    await expect(row.getByRole('button', { name: 'Sửa điểm' })).toBeVisible();
    await expect(row.getByRole('cell', { name: '8', exact: true })).toBeVisible();
    await row.getByRole('button', { name: 'Sửa điểm' }).click();
    const revision = teacher.getByRole('dialog', { name: /Sửa điểm · student 1/ });
    await expect(revision.getByLabel('Điểm', { exact: true })).toHaveValue('8');
    await expect(revision.getByLabel('Nhận xét', { exact: true })).toHaveValue('Đã chấm từ môn học.');
    await revision.getByLabel('Điểm', { exact: true }).fill('9');
    await revision.getByLabel('Nhận xét', { exact: true }).fill('Điểm đã sửa.');
    await revision.getByRole('button', { name: 'Lưu', exact: true }).click();
    await expect(row.getByRole('cell', { name: '9', exact: true })).toBeVisible();
    await student.reload();
    await expect(student.getByText('Điểm · 9/10', { exact: true })).toBeVisible();
    await expect(student.getByText('Nhận xét · Điểm đã sửa.', { exact: true })).toBeVisible();
  } finally {
    await teacherContext.close().catch(() => {});
    await studentContext.close().catch(() => {});
  }
});

test('file homework cannot be assigned after the teacher loses the course assignment', async ({ page }) => {
  await login(page, 'teacher1');
  await page.goto('/courses');
  await page.getByRole('button', { name: /QA Math.*QA Class 1/ }).click();
  await page.locator('.ant-card').filter({ hasText: 'Nội dung chung' }).getByRole('button', { name: /Thêm hoạt động/ }).click();
  await page.route('**/v1/api/assignments', route => route.fulfill({ json: { EC: 0, data: [] } }));
  await page.getByRole('menuitem', { name: 'Bài tập nộp file', exact: true }).click();
  const details = page.locator('.course-activity-page');
  await expect(details.getByText('Bạn không có phân công giảng dạy cho lớp, môn và năm học này.')).toBeVisible();
  await expect(details.getByRole('button', { name: 'Đồng ý', exact: true })).toBeDisabled();
});

test('student cannot open the submission form before release or after the deadline', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-27T08:00:00Z'));
  await login(page, 'student1');
  await page.route('**/v1/api/homeworks', async route => {
    const response = await route.fetch();
    const payload = await response.json();
    const original = payload.data.find(row => row.title === 'QA Homework 1');
    payload.data = [
      { ...original, title: 'Bài đã hết hạn', dueAt: '2026-12-26T00:00:00Z', allowLate: false },
      { ...original, _id: '507f1f77bcf86cd799439011', title: 'Bài chưa mở', availableFrom: '2026-12-28T00:00:00Z' },
    ];
    await route.fulfill({ response, json: payload });
  });
  await page.goto('/assignments');
  const expired = page.getByRole('row').filter({ hasText: 'Bài đã hết hạn' });
  const upcoming = page.getByRole('row').filter({ hasText: 'Bài chưa mở' });
  await expect(expired).toContainText('Đã quá hạn nộp bài');
  await expect(upcoming).toContainText('Bài tập chưa đến thời gian mở');
  for (const row of [expired, upcoming]) await expect(row.getByRole('button', { name: 'Nộp bài', exact: true })).toBeDisabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('material pages support create, edit, student view and teacher delete', async ({ browser, baseURL }) => {
  test.setTimeout(60000);
  const teacherContext = await browser.newContext({ baseURL });
  const studentContext = await browser.newContext({ baseURL });
  const teacher = await teacherContext.newPage();
  const student = await studentContext.newPage();
  teacher.setDefaultTimeout(15000);
  student.setDefaultTimeout(15000);
  const title = 'QA Material Page ' + Date.now();
  try {
    await login(teacher, 'teacher0');
    await teacher.goto('/courses');
    await teacher.getByRole('button', { name: /QA Math.*QA Class 0/ }).click();
    await expect(teacher).toHaveURL(/\/courses\/[a-f0-9]+$/);
    const coursePath = teacher.url();
    await teacher.locator('.ant-card').filter({ hasText: 'Nội dung chung' }).getByRole('button', { name: 'Thêm hoạt động' }).click();
    await teacher.getByRole('menuitem', { name: 'Học liệu', exact: true }).click();
    await teacher.getByLabel('Tiêu đề', { exact: true }).fill(title);
    await teacher.getByLabel('URL tài liệu').fill('https://example.invalid/math');
    await teacher.getByLabel('Mô tả').fill('Tài liệu môn Toán');
    await teacher.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    await expect(teacher).toHaveURL(/\/activity\/materials\/[a-f0-9]+$/);
    await teacher.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click();
    await teacher.getByLabel('Mô tả').fill('Đã cập nhật tài liệu');
    await teacher.getByRole('button', { name: 'Lưu thay đổi' }).click();
    await expect(teacher.getByText('Đã cập nhật tài liệu', { exact: true })).toBeVisible();
    await login(student, 'student0');
    await student.goto(coursePath);
    await student.getByRole('button', { name: title, exact: true }).click();
    await expect(student.getByText('Đã cập nhật tài liệu', { exact: true })).toBeVisible();
    await expect(student.getByRole('button', { name: 'Chỉnh sửa', exact: true })).toHaveCount(0);
    await teacher.getByRole('button', { name: 'Xóa', exact: true }).click();
    await teacher.locator('.ant-popconfirm:visible').getByRole('button', { name: 'Xóa', exact: true }).click();
    await expect(teacher).toHaveURL(coursePath);
    await expect(teacher.getByRole('button', { name: title, exact: true })).toHaveCount(0);
  } finally {
    await teacherContext.close();
    await studentContext.close();
  }
});

test('course essay grading opens a popup and can revise an awarded score', async ({ browser, baseURL }) => {
  test.setTimeout(60000);
  const teacherContext = await browser.newContext({ baseURL });
  const studentContext = await browser.newContext({ baseURL });
  const teacher = await teacherContext.newPage();
  const student = await studentContext.newPage();
  try {
    await login(teacher, 'teacher0');
    await login(student, 'student0');
    const teacherHeaders = { Authorization: 'Bearer ' + await teacher.evaluate(() => localStorage.getItem('access_token')) };
    const studentHeaders = { Authorization: 'Bearer ' + await student.evaluate(() => localStorage.getItem('access_token')) };
    const course = (await (await teacher.request.get('/v1/api/courses', { headers: teacherHeaders })).json()).data.find(row => row.className === 'QA Class 0' && row.subjectName === 'QA Math');
    const title = 'QA Course Essay ' + Date.now();
    const created = await teacher.request.post('/v1/api/exams', { headers: teacherHeaders, data: {
      title, classId: course.classId, subjectId: course.subjectId, activityType: 'EXAM',
      status: 'PUBLISHED', showResults: true, durationMinutes: 45, maxAttempts: 1,
      startAt: new Date(Date.now() - 60000).toISOString(), endAt: new Date(Date.now() + 3600000).toISOString(),
      questions: [{ type: 'ESSAY', prompt: 'Giải thích phép tính', points: 5 }],
    } });
    expect(created.status()).toBe(201);
    const exam = (await created.json()).data;
    const started = await student.request.post('/v1/api/exams/' + exam._id + '/attempts', { headers: studentHeaders });
    expect(started.status()).toBe(201);
    const attempt = (await started.json()).data;
    const submission = await student.request.post('/v1/api/exam-attempts/' + attempt._id + '/submit', { headers: studentHeaders, data: {
      answers: [{ questionId: exam.questions[0]._id, answerText: 'Lời giải tự luận' }],
    } });
    expect(submission.status()).toBe(200);
    const activityPath = '/courses/' + course._id + '/activity/exams/' + exam._id;
    await teacher.goto(activityPath);
    const row = teacher.getByRole('row').filter({ hasText: 'student 0' });
    await row.getByRole('button', { name: 'Chấm lượt 1' }).click();
    const grading = teacher.getByRole('dialog', { name: /Chấm tự luận/ });
    await expect(grading.getByText('Lời giải tự luận', { exact: true })).toBeVisible();
    await grading.getByLabel('Điểm tự luận câu 1').fill('3');
    await grading.getByRole('button', { name: 'Lưu điểm' }).click();
    await expect(row).toContainText('3/5');
    await row.getByRole('button', { name: 'Sửa điểm lượt 1' }).click();
    const revision = teacher.getByRole('dialog', { name: /Sửa điểm tự luận/ });
    await expect(revision.getByLabel('Điểm tự luận câu 1')).toHaveAttribute('aria-valuenow', '3');
    await revision.getByLabel('Điểm tự luận câu 1').fill('4');
    await revision.getByRole('button', { name: 'Lưu điểm' }).click();
    await expect(row).toContainText('4/5');
    await student.goto(activityPath);
    await expect(student.getByRole('cell', { name: /4\/5/ })).toBeVisible();
  } finally {
    await teacherContext.close().catch(() => {});
    await studentContext.close().catch(() => {});
  }
});

test('published course exam answer correction refreshes student results and the gradebook', async ({ browser, baseURL }) => {
  test.setTimeout(60000);
  const teacherContext = await browser.newContext({ baseURL });
  const studentContext = await browser.newContext({ baseURL });
  const teacher = await teacherContext.newPage();
  const student = await studentContext.newPage();
  try {
    await login(teacher, 'teacher0');
    await login(student, 'student0');
    const teacherHeaders = { Authorization: 'Bearer ' + await teacher.evaluate(() => localStorage.getItem('access_token')) };
    const studentHeaders = { Authorization: 'Bearer ' + await student.evaluate(() => localStorage.getItem('access_token')) };
    const course = (await (await teacher.request.get('/v1/api/courses', { headers: teacherHeaders })).json()).data.find(row => row.className === 'QA Class 0' && row.subjectName === 'QA Math');
    const created = await teacher.request.post('/v1/api/exams', { headers: teacherHeaders, data: {
      title: 'QA Answer Correction ' + Date.now(), classId: course.classId, subjectId: course.subjectId, activityType: 'EXAM',
      status: 'PUBLISHED', showResults: true, durationMinutes: 45, maxAttempts: 1, gradeTarget: { semester: 1, type: 'MIDTERM' },
      startAt: new Date(Date.now() - 60000).toISOString(), endAt: new Date(Date.now() + 3600000).toISOString(),
      questions: [{ type: 'MCQ', prompt: 'Đáp án cần điều chỉnh', options: [{ key: 'A', text: 'Cũ' }, { key: 'B', text: 'Mới' }], correctKey: 'A', points: 5 }],
    } });
    expect(created.status()).toBe(201);
    const exam = (await created.json()).data;
    const started = await student.request.post('/v1/api/exams/' + exam._id + '/attempts', { headers: studentHeaders });
    expect(started.status()).toBe(201);
    const attempt = (await started.json()).data;
    const submitted = await student.request.post('/v1/api/exam-attempts/' + attempt._id + '/submit', { headers: studentHeaders, data: { answers: [{ questionId: exam.questions[0]._id, answerKey: 'B' }] } });
    expect((await submitted.json()).data).toMatchObject({ gradeSyncStatus: 'SYNCED', score: 0 });
    const activityPath = '/courses/' + course._id + '/activity/exams/' + exam._id;
    await teacher.goto(activityPath);
    const row = teacher.getByRole('row').filter({ hasText: 'student 0' });
    await expect(row).toContainText('0/5');
    await teacher.getByRole('button', { name: 'Sửa đáp án / chấm lại', exact: true }).click();
    const modal = teacher.getByRole('dialog', { name: 'Sửa đáp án và chấm lại' });
    await expect(modal.getByRole('radio', { name: 'A. Cũ' })).toBeChecked();
    await modal.getByRole('radio', { name: 'B. Mới' }).check();
    await modal.getByLabel('Lý do sửa đáp án').fill('Đáp án chính thức');
    const corrected = teacher.waitForResponse(response => response.url().endsWith('/answer-corrections') && response.request().method() === 'POST');
    await modal.getByRole('button', { name: 'Chấm lại toàn bộ (1 câu sửa)' }).click();
    const result = await corrected;
    expect(result.status()).toBe(200);
    expect((await result.json()).data).toMatchObject({ submittedCount: 1, changedScoreCount: 1, syncedStudents: 1, syncStatus: 'SYNCED' });
    await expect(modal.getByText('Đã ghi sổ điểm cho 1/1 học sinh.')).toBeVisible();
    await modal.getByRole('button', { name: 'Đóng', exact: true }).click();
    await expect(row).toContainText('5/5');
    await row.getByRole('button', { name: 'Xem lượt 1' }).click();
    const work = teacher.getByRole('dialog', { name: /Xem bài làm/ });
    await work.getByText('Lịch sử chấm lại', { exact: true }).click();
    await expect(work.getByText(/0 → 5\/5/)).toBeVisible();
    await work.getByRole('button', { name: 'Đóng', exact: true }).click();
    await student.goto(activityPath);
    await expect(student.getByRole('cell', { name: /5\/5/ })).toBeVisible();
    await expect(student.getByRole('button', { name: 'Sửa đáp án / chấm lại' })).toHaveCount(0);
    await teacher.goto('/courses/' + course._id);
    await teacher.getByRole('button', { name: 'Sổ điểm', exact: true }).click();
    await expect(teacher.getByRole('dialog').getByLabel('Giữa kỳ — student 0', { exact: true })).toHaveValue('10');
  } finally {
    await teacherContext.close().catch(() => {});
    await studentContext.close().catch(() => {});
  }
});
