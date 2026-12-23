import { test, expect } from '@playwright/test';
const scenarioPassword = 'Integration@Test123456!';

test('current teaching scope filters retakes and rejects homework and lesson actions from a stale page', async ({ page, request }) => {
  test.setTimeout(60000);
  const signIn = async (account, password = 'Phase0@Test123') => {
    const response = await request.post('/v1/api/auth/login', { data: { email: `${account}@test.invalid`, password } });
    expect(response.status()).toBe(200);
    return { Authorization: `Bearer ${(await response.json()).data.access_token}` };
  };
  const admin = await signIn('admin0');
  const get = async (path, headers = admin) => {
    const response = await request.get(`/v1/api${path}`, { headers });
    expect(response.status()).toBe(200);
    return (await response.json()).data;
  };
  const create = async (path, headers, data) => {
    const response = await request.post(`/v1/api${path}`, { headers, data });
    const result = await response.json();
    expect(response.status(), result.EM).toBe(201);
    return result.data;
  };
  const classes = await get('/classes');
  const cls = classes.find(c => c.name === 'QA Class 0');
  const account = `boundary-teacher-${test.info().workerIndex}`;
  const owner = await create('/users', admin, { name: 'QA Boundary Teacher', email: `${account}@test.invalid`, password: scenarioPassword, role: 'SUBJECT_TEACHER' });
  const subject = await create('/subjects', admin, { name: 'QA Boundary Subject', code: `BOUNDARY_${test.info().workerIndex}`, gradeLevels: [10] });
  const teacher = await signIn(account, scenarioPassword);
  const pupilAccount = `boundary-pupil-${test.info().workerIndex}`, outsideAccount = `boundary-outside-${test.info().workerIndex}`;
  await create('/users', admin, { name: 'QA Boundary Pupil', email: `${pupilAccount}@test.invalid`, password: scenarioPassword, role: 'STUDENT', classId: cls._id });
  await create('/users', admin, { name: 'QA Boundary Outside', email: `${outsideAccount}@test.invalid`, password: scenarioPassword, role: 'STUDENT', classId: classes.find(c => c.name === 'QA Transfer Class 0')._id });
  const pupil = await signIn(pupilAccount, scenarioPassword), outsidePupil = await signIn(outsideAccount, scenarioPassword);
  const refs = { classId: cls._id, subjectId: subject._id, academicYearId: cls.academicYearId._id || cls.academicYearId };
  await create('/assignments', admin, { ...refs, teacherId: owner._id });
  const homework = await create('/homeworks', teacher, { ...refs, title: 'Scope stale homework', availableFrom: '2026-09-01', dueAt: '2027-05-31' });
  const lesson = await create('/lesson-plans', teacher, { ...refs, title: 'Scope stale lesson', objectives: 'Objectives', content: 'Content', activities: [{ title: 'Activity', durationMinutes: 10 }] });
  await create('/retake-requests', pupil, { subjectId: subject._id, reason: 'Scope own retake' });
  await create('/retake-requests', outsidePupil, { subjectId: subject._id, reason: 'Scope outside retake' });
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(scenarioPassword);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const loaded = page.waitForResponse(r => r.url().endsWith('/retake-requests') && r.request().method() === 'GET');
  await page.goto('/assignments');
  expect((await loaded).status()).toBe(200);
  const row = page.getByRole('row').filter({ hasText: 'Scope stale homework' });
  await expect(row.getByRole('button', { name: 'Mở bài', exact: true })).toBeEnabled();
  await expect(page.getByText('Scope own retake', { exact: true })).toBeVisible();
  await expect(page.getByText('Scope outside retake', { exact: true })).toHaveCount(0);
  const me = await get('/auth/me', teacher), assignments = await get('/assignments');
  for (const assignment of assignments.filter(a => (a.teacherId?._id || a.teacherId) === me._id)) {
    expect((await request.delete(`/v1/api/assignments/${assignment._id}`, { headers: admin })).status()).toBe(200);
  }
  const published = page.waitForResponse(r => r.url().endsWith(`/homeworks/${homework._id}/publish`));
  await row.getByRole('button', { name: 'Mở bài', exact: true }).click();
  expect((await published).status()).toBe(404);
  await expect(page.getByText('Không tìm thấy bài tập trong phạm vi', { exact: true })).toBeVisible();
  const refreshed = page.waitForResponse(r => r.url().endsWith('/retake-requests') && r.request().method() === 'GET');
  await page.reload();
  expect((await (await refreshed).json()).data).toEqual([]);
  await expect(page.getByRole('row').filter({ hasText: 'Scope stale homework' })).toHaveCount(0);
  await expect(page.getByText('Scope own retake', { exact: true })).toHaveCount(0);
  await page.goto('/lesson-plans');
  const lessonRow = page.getByRole('row').filter({ hasText: 'Scope stale lesson' });
  await expect(lessonRow.getByRole('button', { name: 'Gửi duyệt', exact: true })).toBeVisible();
  const submitted = page.waitForResponse(r => r.url().endsWith(`/lesson-plans/${lesson._id}/submit`));
  await lessonRow.getByRole('button', { name: 'Gửi duyệt', exact: true }).click();
  expect((await submitted).status()).toBe(403);
  await expect(page.getByText('Không được phân công lớp/môn này', { exact: true })).toBeVisible();
  expect((await get(`/homeworks/${homework._id}`)).status).toBe('DRAFT');
  expect((await get(`/lesson-plans/${lesson._id}`)).status).toBe('DRAFT');
});
