import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const base = process.env.AUDIT_BASE_URL || 'http://127.0.0.1:5175';
const output = process.env.AUDIT_OUTPUT_DIR || 'test-results/performance-audit';
const runs = Number(process.env.AUDIT_RUNS || 3);
const profiles = {
  local: null,
  constrained: { latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8, cpu: 4 },
};
const routes = [
  { route: '/login' },
  { route: '/dashboard', account: 'admin0' },
  { route: '/assignments', account: 'teacher0' },
  { route: '/exams', account: 'student0' },
];
const browser = await chromium.launch();
const states = {};
const samples = [];
const errors = [];

async function authenticate(account) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(base + '/login');
    await page.getByLabel('Email', { exact: true }).fill(account + '@test.invalid');
    await page.getByLabel('Mật khẩu', { exact: true }).fill('Phase0@Test123');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.waitForURL('**/dashboard');
    await page.locator('.app-route-content').waitFor();
    return await context.storageState();
  } finally { await context.close(); }
}

async function measure(route, account, profile, iteration) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    ...(account ? { storageState: states[account] } : {}),
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__auditVitals = { lcp: 0, cls: 0 };
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) window.__auditVitals.lcp = entry.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__auditVitals.cls += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    const cdp = await context.newCDPSession(page);
    const requests = new Map();
    let bytes = 0, scriptBytes = 0;
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    cdp.on('Network.requestWillBeSent', event => requests.set(event.requestId, { url: event.request.url, type: event.type }));
    cdp.on('Network.loadingFinished', event => {
      const request = requests.get(event.requestId);
      if (request) {
        bytes += event.encodedDataLength;
        if (request.type === 'Script') scriptBytes += event.encodedDataLength;
      }
    });
    const settings = profiles[profile];
    if (settings) {
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: settings.latency,
        downloadThroughput: settings.downloadThroughput, uploadThroughput: settings.uploadThroughput,
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: settings.cpu });
    }
    await page.goto(base + route, { waitUntil: 'commit', timeout: 60000 });
    if (route === '/login') {
      await page.getByRole('button', { name: 'Đăng nhập', exact: true }).waitFor({ timeout: 60000 });
    } else {
      await page.waitForFunction(() => document.querySelector('.app-route-content')?.childElementCount
        && !document.querySelector('.ant-spin-spinning, .dashboard-loading'), null, { timeout: 60000 });
    }
    const readyMs = await page.evaluate(() => performance.now());
    await page.waitForTimeout(1500);
    const vitals = await page.evaluate(() => ({
      ...window.__auditVitals,
      fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0,
      load: performance.getEntriesByType('navigation')[0]?.loadEventEnd || 0,
    }));
    const external = [...requests.values()].filter(r => {
      try { return new URL(r.url).origin !== new URL(base).origin; } catch { return false; }
    }).map(r => r.url);
    return { route, profile, iteration, readyMs: Math.round(readyMs), lcp: Math.round(vitals.lcp),
      fcp: Math.round(vitals.fcp), cls: Number(vitals.cls.toFixed(3)), load: Math.round(vitals.load),
      bytes, scriptBytes, requests: requests.size, external: [...new Set(external.map(url => new URL(url).hostname))] };
  } finally { await context.close(); }
}

try {
  await mkdir(output, { recursive: true });
  for (const account of new Set(routes.map(r => r.account).filter(Boolean))) states[account] = await authenticate(account);
  for (const profile of Object.keys(profiles)) {
    for (const { route, account } of routes) {
      for (let iteration = 1; iteration <= runs; iteration++) {
        try { samples.push(await measure(route, account, profile, iteration)); }
        catch (error) { errors.push({ route, profile, iteration, error: error.message.slice(0, 400) }); }
      }
      console.log(profile + ' ' + route + ' measured');
    }
  }
} finally { await browser.close(); }
const medians = [];
for (const profile of Object.keys(profiles)) for (const { route } of routes) {
  const group = samples.filter(s => s.profile === profile && s.route === route);
  const row = { profile, route, runs: group.length };
  for (const key of ['readyMs', 'lcp', 'fcp', 'cls', 'load', 'bytes', 'scriptBytes', 'requests']) {
    const values = group.map(s => s[key]).sort((a, b) => a - b);
    row[key] = values[Math.floor(values.length / 2)] ?? null;
  }
  medians.push(row);
}
await writeFile(path.join(output, 'report.json'), JSON.stringify({ base, profiles, runs, samples, medians, errors }, null, 2));
console.log(JSON.stringify(medians, null, 2));
if (errors.length) process.exitCode = 1;
