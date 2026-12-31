import { chromium, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const origin = new URL(process.argv[2] ?? '').origin;
if (!origin.startsWith('https://')) throw new Error('Use the verified public HTTPS URL');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const adminContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const playerContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const report = {
  checkedAt: new Date().toISOString(),
  url: origin,
  health: false,
  adminHtml: false,
  publicAccess: false,
  noLogin: false,
  playerConnected: false,
  playbackApplied: false,
  cleanup: false,
  skipped: [],
};
let added = null;
let csrf = '';
const headers = () => ({ Origin: origin, 'x-csrf-token': csrf });
try {
  const health = await adminContext.request.get(`${origin}/healthz`);
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ ok: true });
  report.health = true;
  const admin = await adminContext.newPage();
  await admin.goto(`${origin}/admin`);
  await expect(admin.getByRole('heading', { name: 'คืนนี้ อยากร้องเพลงอะไร?' })).toBeVisible({ timeout: 30000 });
  report.adminHtml = true;
  await expect(admin.locator('input[type=password]')).toHaveCount(0);
  await expect(admin.getByRole('textbox', { name: 'ชื่อผู้ใช้ / Username' })).toHaveCount(0);
  report.noLogin = true;
  const me = await adminContext.request.get(`${origin}/api/v1/auth/me`);
  const identity = await me.json();
  csrf = identity.csrf;
  expect(identity.user.public).toBe(true);
  report.publicAccess = true;
  const initial = await adminContext.request
    .get(`${origin}/api/v1/rooms/main/snapshot`)
    .then((r) => r.json());
  mkdirSync('docs/screenshots', { recursive: true });
  if (initial.online) {
    report.skipped.push('Existing active Player preserved; no takeover attempted');
  } else {
    const player = await playerContext.newPage();
    await player.goto(`${origin}/player/main`);
    await expect(player.getByText('CONNECTED', { exact: true })).toBeVisible({ timeout: 30000 });
    report.playerConnected = true;
    if (initial.provider === 'mock' && initial.queue.length === 0) {
      const add = await adminContext.request.post(`${origin}/api/v1/rooms/main/queue`, {
        headers: headers(),
        data: { ref: 'demo-1', singer: 'Deployment check' },
      });
      expect(add.status()).toBe(200);
      added = (await add.json()).id;
      await admin.getByRole('button', { name: 'Play', exact: true }).click();
      await expect(admin.locator('.now-playing .state-tag')).toHaveText('PLAYING', { timeout: 15000 });
      await expect(admin.locator('.command-status')).toContainText('APPLIED', { timeout: 15000 });
      report.playbackApplied = true;
    } else report.skipped.push('Playback mutation skipped: existing queue or real provider');
    await player.screenshot({ path: 'docs/screenshots/online-player.png', fullPage: false });
    if (added) {
      const current = await adminContext.request
        .get(`${origin}/api/v1/rooms/main/snapshot`)
        .then((r) => r.json());
      if (current.currentId === added && current.queue.length === 1) {
        const command = await adminContext.request.post(`${origin}/api/v1/rooms/main/commands`, {
          headers: headers(),
          data: { commandId: randomUUID(), type: 'NEXT' },
        });
        expect(command.status()).toBe(200);
        await expect(admin.locator('.now-playing h2')).toHaveText('ค่ำคืนนี้ เริ่มที่เพลงแรก');
        const history = await adminContext.request.get(`${origin}/api/v1/history`).then((r) => r.json());
        if (history.length === 1 && history[0].item_id === added)
          await adminContext.request.delete(`${origin}/api/v1/history`, { headers: headers() });
        report.cleanup = true;
      }
    }
  }
  await admin.screenshot({ path: 'docs/screenshots/online-admin.png', fullPage: false });
  await admin.setViewportSize({ width: 390, height: 844 });
  await admin.screenshot({ path: 'docs/screenshots/online-mobile.png', fullPage: false });
  expect(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  writeFileSync('docs/ONLINE_VERIFICATION.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await playerContext.close();
  await adminContext.close();
  await browser.close();
}
