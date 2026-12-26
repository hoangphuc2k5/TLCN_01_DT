import { test, expect } from '@playwright/test';

async function signIn(request, account) {
  const r = await request.post('/v1/api/auth/login', { data: { email: `${account}@test.invalid`, password: 'Phase0@Test123' } });
  expect(r.status()).toBe(200);
  return { Authorization: `Bearer ${(await r.json()).data.access_token}` };
}
async function login(page) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill('teacher0@test.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('teacher sees only attendance and timetables from assigned school years after class reuse', async ({ page, request }) => {
  const admin = await signIn(request, 'admin0'), teacher = await signIn(request, 'teacher0');
  const get = async (path, headers = admin) => {
    const r = await request.get(`/v1/api${path}`, { headers }); expect(r.status()).toBe(200); return (await r.json()).data;
  };
  const post = async (path, data, status = 201) => {
    const r = await request.post(`/v1/api${path}`, { headers: admin, data }); const body = await r.json();
    expect(r.status(), body.EM).toBe(status); return body.data;
  };
  const cls = (await get('/classes')).find(row => row.name === 'QA Class 0');
  const math = (await get('/subjects')).find(row => row.code === 'MATH');
  const me = await get('/auth/me', teacher);
  const student = (await get('/users/directory?role=STUDENT')).find(row => row.email === 'student0@test.invalid');
  const oldYear = cls.academicYearId._id || cls.academicYearId;
  const record = (date, note) => post('/attendance', { classId: cls._id, subjectId: math._id, date, period: 1, records: [{ studentId: student._id, status: 'PRESENT', note }] }, 200);
  const old = await record('2026-12-21', 'YEAR_SCOPE_OLD_NOTE');
  expect((await get('/attendance', teacher)).some(row => row._id === old._id)).toBe(true);
  const oldTimetables = await get(`/timetables?academicYearId=${oldYear}`);
  for (const table of oldTimetables.filter(row => String(row.classId?._id || row.classId) === String(cls._id))) {
    const remainingSlots = (table.slots || []).filter(slot => String(slot.teacherId?._id || slot.teacherId) !== String(me._id))
      .map(slot => ({ dayOfWeek: slot.dayOfWeek, period: slot.period, teacherId: slot.teacherId?._id || slot.teacherId, subjectId: slot.subjectId?._id || slot.subjectId, room: slot.room, locked: slot.locked }));
    await post('/timetables', { classId: cls._id, academicYearId: oldYear, slots: remainingSlots }, 200);
  }
  const next = (await get('/academic-years')).find(year => year.name === '2027-2028')
    || await post('/academic-years', { name: '2027-2028', startDate: '2027-08-01', endDate: '2028-07-01' });
  expect((await request.put(`/v1/api/classes/${cls._id}`, { headers: admin, data: { academicYearId: next._id } })).status()).toBe(200);
  for (const row of (await get('/assignments')).filter(row => (row.teacherId?._id || row.teacherId) === me._id)) {
    expect((await request.delete(`/v1/api/assignments/${row._id}`, { headers: admin })).status()).toBe(200);
  }
  await post('/assignments', { teacherId: me._id, classId: cls._id, subjectId: math._id, academicYearId: next._id });
  const current = await record('2027-09-06', 'YEAR_SCOPE_CURRENT_NOTE');
  expect(await get(`/timetables?academicYearId=${oldYear}`, teacher)).toEqual([]);
  expect(await get('/timetables/schedule?fromDate=2026-12-21&toDate=2026-12-21', teacher)).toEqual([]);
  const table = await post('/timetables', { classId: cls._id, academicYearId: next._id,
    slots: [{ dayOfWeek: 1, period: 1, teacherId: me._id, subjectId: math._id }] }, 200);
  expect((await request.patch(`/v1/api/timetables/${table._id}/approve`, { headers: admin })).status()).toBe(200);
  expect((await get('/attendance', teacher)).map(row => row._id)).toEqual([current._id]);
  await page.clock.setFixedTime(new Date('2027-09-06T08:00:00Z'));
  await login(page);
  const loaded = page.waitForResponse(r => r.url().includes('/v1/api/attendance?') && r.request().method() === 'GET');
  await page.goto('/attendance');
  await page.getByRole('button', { name: 'Tiết 1: QA Math (QA Class 0)', exact: true }).click();
  expect((await (await loaded).json()).data.map(row => row._id)).toEqual([current._id]);
  await expect(page.getByText('YEAR_SCOPE_CURRENT_NOTE', { exact: true })).toBeVisible();
  await expect(page.getByText('YEAR_SCOPE_OLD_NOTE', { exact: true })).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Xuất Excel', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
  await page.screenshot({ path: 'test-results/year-session-attendance.png', fullPage: true });
});

test('a browser realtime connection closes before disclosing metadata after teacher account lock', async ({ page, request }) => {
  const admin = await signIn(request, 'admin0');
  const users = (await (await request.get('/v1/api/users/directory', { headers: admin })).json()).data;
  const teacher = users.find(row => row.email === 'teacher0@test.invalid');
  await login(page);
  const opened = page.waitForEvent('websocket', { predicate: socket => socket.url().includes('/v1/ws/messages') });
  await page.goto('/messages');
  const socket = await opened, frames = [];
  socket.on('framereceived', frame => frames.push(JSON.parse(String(frame.payload))));
  await expect(page.getByText('Realtime đã kết nối', { exact: true })).toBeVisible();
  const closed = new Promise(resolve => socket.once('close', resolve));
  expect((await request.put(`/v1/api/users/${teacher._id}`, { headers: admin, data: { status: 'INACTIVE' } })).status()).toBe(200);
  const r = await request.post('/v1/api/messages', { headers: admin, data: { receiverId: teacher._id, subject: 'After lock', body: 'Synthetic browser revocation check' } });
  expect(r.status()).toBe(201);
  const message = (await r.json()).data;
  await closed;
  expect(frames.some(frame => frame.type === 'message.created' && frame.message?._id === message._id)).toBe(false);
});
