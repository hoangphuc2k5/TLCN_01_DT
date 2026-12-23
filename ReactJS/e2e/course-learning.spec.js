import { test, expect } from '@playwright/test';

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(account + '@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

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
    await teacher.getByRole('button', { name: /QA Math.*QA Class 0/ }).click();
    const course = (await (await loaded).json()).data;
    const attendanceRead = teacher.waitForResponse(r => r.url().includes('/v1/api/attendance?'));
    await teacher.getByRole('button', { name: 'Điểm danh', exact: true }).click();
    let dialog = teacher.getByRole('dialog');
    const historyQuery = new URL((await attendanceRead).url()).searchParams;
    expect(historyQuery.get('classId')).toBe(course.classId);
    expect(historyQuery.get('subjectId')).toBe(course.subjectId);
    await dialog.getByRole('button', { name: 'Tiết 1: QA Math (QA Class 0)', exact: true }).click();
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
    await parentAttendance.getByRole('row').filter({ hasText: '07/09/2026' }).getByRole('button', { name: 'Mở rộng dòng' }).click();
    await expect(parentAttendance.getByRole('row', { name: 'student 0 Có mặt —', exact: true })).toBeVisible();
    await expect(parentAttendance.getByRole('row').filter({ hasText: 'peer 0' })).toHaveCount(0);
    await expect(parentAttendance.getByRole('button', { name: 'Lưu điểm danh' })).toHaveCount(0);
  } finally {
    await teacherContext.close();
    await parentContext.close();
  }
});

test('teacher creates a question-based assignment in a course and student completes it', async ({ browser, baseURL }) => {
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
    await expect(teacher.getByRole('heading', { name: 'QA Math · QA Class 0' })).toBeVisible();
    await teacher.getByRole('button', { name: /Thêm chương/ }).click();
    const chapterDialog = teacher.getByRole('dialog');
    await chapterDialog.getByLabel('Tên chương / tuần').fill('Chương QA');
    await chapterDialog.getByRole('button').last().click();
    const chapter = teacher.locator('.ant-card').filter({ hasText: 'Chương QA' });
    await chapter.getByRole('button', { name: /Thêm hoạt động/ }).click();
    await teacher.getByRole('menuitem', { name: 'Bài tập câu hỏi', exact: true }).click();
    const dialog = teacher.getByRole('dialog');
    await dialog.getByLabel('Tiêu đề đề thi').fill(title);
    await dialog.getByLabel('Nội dung câu hỏi / câu dẫn').fill('2 + 2 bằng bao nhiêu?');
    await dialog.getByLabel('Phương án A').fill('4');
    await dialog.getByLabel('Phương án B').fill('5');
    await dialog.getByRole('button', { name: /Thêm câu/ }).click();
    await dialog.getByRole('button', { name: 'Xem trước đề', exact: true }).click();
    const preview = teacher.getByRole('dialog').last();
    await expect(preview.getByText('2 + 2 bằng bao nhiêu?', { exact: false })).toBeVisible();
    await preview.getByRole('button', { name: 'Đóng xem trước' }).click();
    const created = teacher.waitForResponse(response => response.url().endsWith('/v1/api/exams') && response.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
    expect((await created).status()).toBe(201);
    await expect(teacher.getByRole('radiogroup', { name: 'segmented control' })).toHaveCount(0);
    await expect(teacher.getByRole('button', { name: 'Quản lý bài tập câu hỏi' })).toHaveCount(0);
    await expect(chapter.getByRole('button', { name: title })).toBeVisible();
    await chapter.getByRole('button', { name: title }).click();
    const details = teacher.getByRole('dialog', { name: title, exact: true });
    await expect(details.getByText('Chưa làm', { exact: true }).first()).toBeVisible();
    await details.getByRole('button', { name: 'Xem / sửa đề' }).click();
    await expect(teacher.getByRole('dialog').last().getByLabel('Tiêu đề đề thi')).toHaveValue(title);
    await teacher.getByRole('dialog').last().getByRole('button', { name: 'Hủy', exact: true }).click();
    await details.getByRole('button', { name: 'Mở đề', exact: true }).click();
    await expect(details.getByRole('button', { name: 'Công bố kết quả' })).toBeVisible();
    await login(student, 'student0');
    await student.goto('/courses');
    await student.getByRole('button', { name: /QA Math.*QA Class 0/ }).click();
    await student.getByRole('button', { name: title, exact: true }).click();
    const studentRow = student.getByRole('row').filter({ hasText: title });
    await studentRow.getByRole('button', { name: 'Làm bài' }).click();
    const taking = student.getByRole('dialog').last();
    await taking.getByRole('radio', { name: 'A. 4' }).check();
    await taking.getByRole('button', { name: 'Nộp bài' }).click();
    await expect(student.getByText('Nộp bài thành công', { exact: false })).toBeVisible();
    await details.getByRole('button', { name: 'Làm mới' }).click();
    await expect(details.getByRole('row').filter({ hasText: 'student 0' })).toContainText('Đã nộp');
    await expect(details.getByText('Chưa làm', { exact: true }).first()).toBeVisible();
    await details.getByRole('button', { name: 'Công bố kết quả' }).click();
    await student.reload();
    const activity = student.locator('.course-activity').filter({ hasText: title });
    await expect(activity).toContainText('Đã có điểm');
    for (const width of [360, 768, 1280]) {
      await student.setViewportSize({ width, height: 900 });
      await student.goto('/courses');
      await expect(student.getByRole('button', { name: /QA Math.*QA Class 0/ })).toBeVisible();
      const scroll = await student.evaluate(() => ({ actual: document.documentElement.scrollWidth, viewport: window.innerWidth }));
      expect(scroll.actual).toBeLessThanOrEqual(scroll.viewport + 1);
    }
  } finally {
    await teacherContext.close().catch(() => {});
    await studentContext.close().catch(() => {});
  }
});


test('clicking a file assignment opens the class roster and permits grading', async ({ browser, baseURL }) => {
  test.setTimeout(60000);
  const teacherContext = await browser.newContext({ baseURL });
  const studentContext = await browser.newContext({ baseURL });
  const teacher = await teacherContext.newPage();
  const student = await studentContext.newPage();
  const title = 'QA Chapter File ' + Date.now();
  try {
    await login(teacher, 'teacher1');
    await teacher.goto('/courses');
    await teacher.getByRole('button', { name: /QA Math.*QA Class 1/ }).click();
    const general = teacher.locator('.ant-card').filter({ hasText: 'Nội dung chung' });
    await general.getByRole('button', { name: /Thêm hoạt động/ }).click();
    await teacher.getByRole('menuitem', { name: 'Bài tập nộp file', exact: true }).click();
    const builder = teacher.getByRole('dialog');
    await builder.getByLabel('Tiêu đề', { exact: true }).fill(title);
    await builder.getByLabel('Đề bài / hướng dẫn').fill('Nộp lời giải của em.');
    await builder.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    await teacher.getByRole('button', { name: title, exact: true }).click();
    const details = teacher.getByRole('dialog', { name: title, exact: true });
    await details.getByRole('button', { name: 'Mở bài', exact: true }).click();
    await expect(details.getByRole('button', { name: 'Đóng bài', exact: true })).toBeVisible();
    await expect(details.getByText('Chưa nộp', { exact: true }).first()).toBeVisible();

    await login(student, 'student1');
    await student.goto('/courses');
    await student.getByRole('button', { name: /QA Math.*QA Class 1/ }).click();
    await student.getByRole('button', { name: title, exact: true }).click();
    await student.getByRole('button', { name: 'Nộp bài', exact: true }).click();
    const submission = student.getByRole('dialog').last();
    await submission.getByLabel('Nội dung bài làm', { exact: true }).fill('Bài làm từ chương học');
    await submission.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    await expect(student.getByText('Đã nộp bài trực tuyến', { exact: false })).toBeVisible();

    await details.getByRole('button', { name: 'Làm mới', exact: true }).click();
    const row = details.getByRole('row').filter({ hasText: 'student 1' });
    await expect(row).toContainText('Đã nộp');
    await row.getByRole('button', { name: 'Chấm bài', exact: true }).click();
    await details.getByLabel('Điểm', { exact: true }).fill('8');
    await details.getByLabel('Nhận xét', { exact: true }).fill('Đã chấm từ môn học.');
    await details.getByRole('button', { name: 'Lưu', exact: true }).click();
    await expect(row).toContainText('Đã chấm');
  } finally {
    await teacherContext.close().catch(() => {});
    await studentContext.close().catch(() => {});
  }
});
