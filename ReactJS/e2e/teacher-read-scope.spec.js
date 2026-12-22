import { test, expect } from '@playwright/test';

test('teacher history, Excel, dashboard and exams respect subject scope, revocation and academic year', async ({ page, request }) => {
  test.setTimeout(60000);
  const signIn = async account => {
    const r = await request.post('/v1/api/auth/login', { data: { email: `${account}@test.invalid`, password: 'Phase0@Test123' } });
    expect(r.status()).toBe(200); return { Authorization: `Bearer ${(await r.json()).data.access_token}` };
  };
  const admin = await signIn('admin0'), teacher = await signIn('teacher0'), student = await signIn('student0');
  const get = async (path, headers = admin) => {
    const r = await request.get(`/v1/api${path}`, { headers }); expect(r.status()).toBe(200);
    return (await r.json()).data;
  };
  const post = async (path, data, headers = admin, status = 201) => {
    const r = await request.post(`/v1/api${path}`, { headers, data }); const body = await r.json();
    expect(r.status(), body.EM).toBe(status); return body.data;
  };
  const classes = await get('/classes'), subjects = await get('/subjects');
  const cls = classes.find(row => row.name === 'QA Class 0'), math = subjects.find(row => row.code === 'MATH');
  const pupil = await get('/auth/me', student), me = await get('/auth/me', teacher);
  const refs = { classId: cls._id, subjectId: math._id, academicYearId: cls.academicYearId._id || cls.academicYearId };
  const lit = await post('/subjects', { name: 'QA Literature Read Scope', code: 'LIT_READ_SCOPE', gradeLevels: [10] });
  for (const [subjectId, period, note] of [[math._id, 1, 'READ_SCOPE_MATH'], [lit._id, 2, 'READ_SCOPE_FORBIDDEN_LIT']]) {
    await post('/attendance', { classId: cls._id, subjectId, date: '2026-12-21', period, records: [{ studentId: pupil._id, status: 'PRESENT', note }] }, admin, 200);
  }
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('teacher0@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const historyLoaded = page.waitForResponse(r => r.url().endsWith('/v1/api/attendance') && r.request().method() === 'GET');
  await page.goto('/attendance');
  const history = (await (await historyLoaded).json()).data;
  expect(history.length).toBeGreaterThan(0);
  expect(history.every(row => row.subjectId?._id === math._id)).toBe(true);
  const mathRow = page.getByRole('row').filter({ hasText: 'QA Math' });
  await expect(mathRow).toBeVisible();
  await mathRow.locator('.ant-table-row-expand-icon').click();
  await expect(page.getByText('READ_SCOPE_MATH', { exact: true })).toBeVisible();
  await expect(page.getByText('QA Literature Read Scope', { exact: true })).toHaveCount(0);
  await expect(page.getByText('READ_SCOPE_FORBIDDEN_LIT', { exact: true })).toHaveCount(0);
  const exportResponse = page.waitForResponse(r => r.url().includes('/v1/api/export/attendance'));
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Xuất Excel', exact: true }).click();
  expect((await exportResponse).status()).toBe(200);
  expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
  await page.screenshot({ path: 'test-results/teacher-read-scope-attendance.png', fullPage: true });
  const homework = await post('/homeworks', { ...refs, title: 'Read scope revoked homework', availableFrom: '2026-09-01', dueAt: '2027-05-31' }, teacher);
  expect((await request.patch(`/v1/api/homeworks/${homework._id}/publish`, { headers: teacher, data: {} })).status()).toBe(200);
  await post(`/homeworks/${homework._id}/submissions`, { answerText: 'Synthetic answer' }, student);
  const assignments = await get('/assignments');
  for (const assignment of assignments.filter(row => (row.teacherId?._id || row.teacherId) === me._id)) {
    expect((await request.delete(`/v1/api/assignments/${assignment._id}`, { headers: admin })).status()).toBe(200);
  }
  expect(await get('/homeworks', teacher)).toEqual([]);
  const dashboardLoaded = page.waitForResponse(r => r.url().endsWith('/v1/api/dashboard') && r.request().method() === 'GET');
  await page.goto('/dashboard');
  const dashboard = (await (await dashboardLoaded).json()).data;
  expect(dashboard.analytics.assignments).toEqual({ assignments: 0, submitted: 0, graded: 0, pendingUploads: 0 });
  const metric = page.locator('.dashboard-metric').filter({ has: page.getByText('Bài tập', { exact: true }) });
  await expect(metric.locator('strong')).toHaveText('0');
  await page.screenshot({ path: 'test-results/teacher-read-scope-dashboard.png', fullPage: true });
  const old = await post('/exams', { ...refs, title: 'Read scope old-year exam', questions: [{ type: 'MCQ', prompt: 'Synthetic question', options: [{ key: 'A', text: 'A' }, { key: 'B', text: 'B' }], correctKey: 'A', points: 1 }] });
  const next = await post('/academic-years', { name: '2027-2028', startDate: '2027-08-01', endDate: '2028-07-01' });
  expect((await request.put(`/v1/api/classes/${cls._id}`, { headers: admin, data: { academicYearId: next._id } })).status()).toBe(200);
  await post('/assignments', { ...refs, academicYearId: next._id, teacherId: me._id });
  const fresh = await post('/exams', { ...refs, academicYearId: next._id, title: 'Read scope current-year exam', questions: [] }, teacher);
  const examsLoaded = page.waitForResponse(r => r.url().endsWith('/v1/api/exams') && r.request().method() === 'GET');
  await page.goto('/exams');
  expect((await (await examsLoaded).json()).data.map(row => row._id)).toEqual([fresh._id]);
  await expect(page.getByRole('row').filter({ hasText: fresh.title })).toBeVisible();
  await expect(page.getByText(old.title, { exact: true })).toHaveCount(0);
  expect((await request.get(`/v1/api/exams/${old._id}`, { headers: teacher })).status()).toBe(404);
  expect(await get(`/exam-attempts?examId=${old._id}`, teacher)).toEqual([]);
  await page.screenshot({ path: 'test-results/teacher-read-scope-exams.png', fullPage: true });
});
