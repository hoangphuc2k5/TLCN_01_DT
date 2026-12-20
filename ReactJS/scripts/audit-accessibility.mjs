import { chromium } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core/axe.min.js');
const base = process.env.AUDIT_BASE_URL || 'http://127.0.0.1:5175';
const output = process.env.AUDIT_OUTPUT_DIR || 'test-results/accessibility-audit';
const allRoles = ['superadmin', 'clusteradmin', 'admin0', 'academic0', 'teacher0', 'homeroom0', 'accountant0', 'librarian0', 'student0', 'parent0', 'reader0', 'creator0'];
const roles = process.env.AUDIT_ROLES?.split(',').filter(Boolean) || allRoles;
const widths = (process.env.AUDIT_WIDTHS || '1280,360').split(',').map(Number);
const report = { base, widths, roles, pages: [], touch: [], errors: [] };
const browser = await chromium.launch();

async function login(page, account) {
  await page.goto(`${base}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Email', { exact: true }).fill(`${account}@test.invalid`);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.waitForURL('**/dashboard');
  await page.locator('.app-route-content').waitFor();
}

async function visit(page, route) {
  const pending = new Set();
  let lastActivity = Date.now();
  const onRequest = request => {
    if (!['xhr', 'fetch'].includes(request.resourceType()) || request.url().includes('/notifications/stream')) return;
    pending.add(request);
    lastActivity = Date.now();
  };
  const onDone = request => {
    if (pending.delete(request)) lastActivity = Date.now();
  };
  page.on('request', onRequest);
  page.on('requestfinished', onDone);
  page.on('requestfailed', onDone);
  try {
    await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => {
      const content = document.querySelector('.app-route-content');
      return content?.childElementCount && !document.querySelector('.ant-spin-spinning, .dashboard-loading');
    }, null, { timeout: 20000 });
    const deadline = Date.now() + 10000;
    while (pending.size || Date.now() - lastActivity < 400) {
      if (Date.now() > deadline) throw new Error('Page requests did not settle: ' + [...pending].map(r => new URL(r.url()).pathname).join(', '));
      await page.waitForTimeout(100);
    }
  } finally {
    page.off('request', onRequest);
    page.off('requestfinished', onDone);
    page.off('requestfailed', onDone);
  }
}

async function scan(page, role, width, route) {
  await visit(page, route);
  if (new URL(page.url()).pathname !== route) {
    report.errors.push({ role, width, route, redirectedTo: new URL(page.url()).pathname });
    return;
  }
  await page.addScriptTag({ path: axePath });
  const result = await page.evaluate(async () => {
    const { violations, incomplete } = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    const smallControls = [...document.querySelectorAll('button, [role="button"], input:not([type="hidden"]), select')]
      .filter(el => {
        const r = el.getBoundingClientRect();
        return !el.disabled && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden';
      }).filter(el => { const r = el.getBoundingClientRect(); return r.width < 24 || r.height < 24; }).length;
    return {
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
      smallControls,
      violations: violations.map(v => ({ id: v.id, impact: v.impact, count: v.nodes.length, targets: v.nodes.slice(0, 5).map(n => n.target),
        examples: v.nodes.slice(0, 3).map(n => ({ html: n.html.slice(0, 350), reason: n.failureSummary?.slice(0, 650) })) })),
      incomplete: incomplete.map(v => ({ id: v.id, count: v.nodes.length })),
    };
  });
  report.pages.push({ role, width, route, ...result });
}

async function touchChecks(context, page, role) {
  try {
    await visit(page, '/dashboard');
    await page.getByRole('button', { name: 'Mở menu điều hướng' }).tap();
    await page.locator('.app-mobile-drawer .ant-drawer-close').tap();
    report.touch.push({ role, menuTap: true });
    if (['teacher0', 'student0'].includes(role)) {
      await visit(page, '/assignments');
      const region = page.getByRole('region', { name: 'Bảng bài tập' });
      if (!(await region.count())) throw new Error('Assignment scroll region missing');
      {
        await region.scrollIntoViewIfNeeded();
        const box = await region.boundingBox();
        const cdp = await context.newCDPSession(page);
        const y = Math.round(box.y + Math.min(box.height / 2, 80));
        const start = Math.round(box.x + box.width * 0.85);
        const end = Math.round(box.x + box.width * 0.2);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start, y }] });
        for (let step = 1; step <= 8; step++) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(start + (end - start) * step / 8), y }] });
          await page.waitForTimeout(20);
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(250);
        const assignmentScrollLeft = await region.evaluate(el => el.scrollLeft);
        report.touch.push({ role, assignmentScrollLeft });
        if (assignmentScrollLeft <= 0) throw new Error('Touch swipe did not scroll the assignment table');
        await cdp.detach();
      }
    }
  } catch (error) {
    report.errors.push({ role, touch: error.message });
  }
}

try {
  await mkdir(output, { recursive: true });
  for (const role of roles) {
    const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    try {
      const page = await desktop.newPage();
      await login(page, role);
      let routes = await page.locator('nav[aria-label="Điều hướng chính"] a[href^="/"]').evaluateAll(links =>
        [...new Set(links.map(link => new URL(link.href).pathname))].filter(route => !route.includes(':')));
      if (process.env.AUDIT_ROUTES) routes = routes.filter(route => process.env.AUDIT_ROUTES.split(',').includes(route));
      const state = await desktop.storageState();
      for (const width of widths) {
        const context = await browser.newContext({
          storageState: state, viewport: { width, height: width < 768 ? 800 : 900 },
          ...(width < 768 ? { hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : {}),
        });
        try {
          const view = await context.newPage();
          if (width < 768) await touchChecks(context, view, role);
          for (const route of routes) {
            try { await scan(view, role, width, route); }
            catch (error) { report.errors.push({ role, width, route, error: error.message.slice(0, 400) }); }
          }
        } finally { await context.close(); }
      }
      console.log(`${role} ${routes.length} routes checked`);
    } catch (error) { report.errors.push({ role, error: error.message.slice(0, 400) }); }
    finally { await desktop.close(); }
    await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  }
} finally { await browser.close(); }

console.log(`Scanned ${report.pages.length} pages. Errors ${report.errors.length}. Report ${output}`);
if (report.errors.length || (process.env.AUDIT_FAIL_ON_VIOLATIONS !== 'false' && report.pages.some(page => page.violations.length))) process.exitCode = 1;
