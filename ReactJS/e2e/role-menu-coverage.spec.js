import { test, expect } from '@playwright/test';

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.ant-layout-sider')).toBeVisible({ timeout: 15_000 });
}

const roleMenus = {
  superadmin: ['clusters', 'schools', 'users', 'roles', 'subscriptions', 'templates', 'support', 'audit-logs'],
  clusteradmin: ['schools', 'users', 'roles', 'templates', 'support'],
  admin0: ['schools', 'users', 'roles', 'classes', 'attendance', 'grades', 'fees', 'exams', 'materials', 'assignments', 'contact-book', 'class-life', 'appointments', 'activities', 'conduct', 'rewards', 'admissions', 'templates', 'support', 'audit-logs'],
  academic0: ['users', 'classes', 'attendance', 'exams', 'materials', 'assignments', 'contact-book', 'class-life', 'appointments', 'facilities'],
  teacher0: ['courses', 'contact-book', 'class-life', 'appointments', 'facilities'],
  homeroom0: ['courses', 'conduct', 'rewards', 'contact-book', 'class-life', 'appointments', 'facilities'],
  accountant0: ['fees'],
  librarian0: ['library', 'facilities'],
  student0: ['courses', 'grades', 'fees', 'contact-book', 'class-life', 'activities', 'library', 'conduct', 'rewards'],
  parent0: ['courses', 'fees', 'conduct', 'rewards', 'contact-book', 'class-life', 'appointments', 'library'],
  reader0: ['classes', 'attendance', 'grades', 'fees', 'exams', 'materials', 'library', 'facilities', 'conduct', 'templates', 'support', 'subscriptions', 'jobs'],
  creator0: ['materials'],
};

for (const [account, expectedRoutes] of Object.entries(roleMenus)) {
  test(`${account} sees its expected module menu`, async ({ page }) => {
    await login(page, account);
    const menu = page.locator('.ant-layout-sider');
    const visibleRoutes = new Set();
    const collectRoutes = async () => {
      for (const href of await menu.locator('a[href^="/"]:visible').evaluateAll(links => links.map(link => link.pathname))) {
        visibleRoutes.add(href.slice(1));
      }
    };
    await collectRoutes();
    for (const group of await menu.locator('[role="menuitem"][aria-expanded]').all()) {
      if (await group.getAttribute('aria-expanded') === 'false') await group.click();
      await expect(group).toHaveAttribute('aria-expanded', 'true');
      await collectRoutes();
    }
    for (const route of expectedRoutes) expect(visibleRoutes, `${account} menu missing /${route}`).toContain(route);
    if (visibleRoutes.has('courses') && visibleRoutes.has('timetable')) {
      const routes = [...visibleRoutes];
      expect(routes[routes.indexOf('courses') + 1]).toBe('timetable');
    }
    if (['teacher0', 'homeroom0', 'student0', 'parent0'].includes(account)) {
      expect(visibleRoutes).toContain('timetable');
      for (const route of ['classes', 'attendance', 'exams', 'materials', 'assignments']) expect(visibleRoutes).not.toContain(route);
      if (account !== 'student0') expect(visibleRoutes).not.toContain('grades');
    }
  });
}
