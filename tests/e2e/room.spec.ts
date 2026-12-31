import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

test('independent Admin and Player: auth, automatic connection, queue, acknowledgements and responsive screens', async ({
  browser,
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/admin');
  await page.getByRole('textbox', { name: 'ชื่อผู้ใช้ / Username' }).fill('e2e-admin');
  await page.getByLabel('รหัสผ่าน / Password', { exact: true }).fill('e2e-only-passphrase-2026');
  await page.getByRole('button', { name: 'สร้างบัญชีและเริ่มใช้งาน' }).click();
  await expect(page.getByRole('heading', { name: 'คืนนี้ อยากร้องเพลงอะไร?' })).toBeVisible();
  await expect(page.getByText('เซิร์ฟเวอร์เชื่อมต่อแล้ว', { exact: true })).toBeVisible();
  const search = page.getByRole('textbox', { name: 'ค้นหาเพลงหรือลิงก์ YouTube' });
  await search.fill('ทดสอบระบบ');
  await page.getByRole('button', { name: 'ค้นหา', exact: true }).click();
  await expect(page.locator('.song-card')).toHaveCount(8);
  await page.locator('.song-card').nth(0).getByRole('button', { name: 'เพิ่มลงคิว', exact: true }).click();
  await page.locator('.song-card').nth(1).getByRole('button', { name: 'เพิ่มลงคิว', exact: true }).click();
  await expect(page.locator('.queue-row')).toHaveCount(2);
  const playerContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const player = await playerContext.newPage();
  player.on('pageerror', (e) => errors.push(e.message));
  await player.goto('/player/main');
  await expect(player.getByText('CONNECTED', { exact: true })).toBeVisible();
  await expect(player.getByRole('textbox', { name: 'Pair code' })).toHaveCount(0);
  await expect(page.locator('.now-playing .live-dot')).toContainText('CONNECTED');
  const times: number[] = [];
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.now-playing .state-tag')).toHaveText('PLAYING');
  await expect(player.locator('.player-information h2')).toContainText('ทดสอบระบบ 1');
  await expect(page.locator('.command-status')).toContainText('APPLIED');
  for (let i = 0; i < 10; i++) {
    const start = performance.now();
    await page.getByRole('button', { name: i % 2 === 0 ? 'Pause' : 'Play', exact: true }).click();
    await expect(page.locator('.command-status')).toContainText('APPLIED');
    await expect(page.locator('.now-playing .state-tag')).toHaveText(i % 2 === 0 ? 'PAUSED' : 'PLAYING');
    times.push(performance.now() - start);
  }
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.locator('.now-playing .state-tag')).toHaveText('STOPPED');
  await expect(page.locator('.queue-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.now-playing .state-tag')).toHaveText('PLAYING');
  await player.getByRole('button', { name: 'จำลองจบเพลง / Simulate ended' }).click();
  await expect(page.locator('.now-playing h2')).toContainText('ทดสอบระบบ 2');
  await expect(page.locator('.queue-row')).toHaveCount(0);
  await page.locator('.song-card').nth(2).getByRole('button', { name: 'เพิ่มลงคิว', exact: true }).click();
  await page.locator('.song-card').nth(3).getByRole('button', { name: 'เพิ่มลงคิว', exact: true }).click();
  const firstTitle = await page.locator('.queue-row').first().locator('strong').innerText();
  await page.locator('.queue-row').first().getByRole('button', { name: 'เลื่อนลง', exact: true }).click();
  await expect(page.locator('.queue-row').last().locator('strong')).toHaveText(firstTitle);
  const screenshotDir = 'docs/screenshots';
  mkdirSync(screenshotDir, { recursive: true });
  for (const [name, width, height] of [
    ['desktop', 1366, 768],
    ['mobile', 390, 844],
    ['tablet', 800, 1280],
    ['wide', 1920, 1080],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${screenshotDir}/admin-${name}.png`, fullPage: false });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await player.screenshot({ path: `${screenshotDir}/player-demo.png`, fullPage: false });
  expect(await page.locator('iframe').count()).toBe(0);
  // Library persistence via real browser requests and UI navigation.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page
    .locator('.song-card')
    .first()
    .getByRole('button', { name: 'เก็บรายการโปรด', exact: true })
    .click();
  await page.goto('/admin/favorites');
  await expect(page.locator('.library-row')).toHaveCount(1);
  await page.goto('/admin/playlists');
  await page.getByRole('textbox', { name: 'ชื่อเพลย์ลิสต์ใหม่' }).fill('Demo evening');
  await page.getByRole('button', { name: 'สร้าง', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Demo evening' })).toBeVisible();
  await page.goto('/admin/history');
  await expect(page.locator('.library-row')).toHaveCount(1);
  await page.goto('/admin/settings');
  await page.getByLabel('เปิดให้แขกส่งคำขอ (ต้องอนุมัติก่อน)').check();
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto('/request/main');
  await guest.getByRole('button', { name: 'เข้าร่วมห้อง', exact: true }).click();
  await guest.getByRole('textbox', { name: 'ค้นหาเพลงหรือลิงก์ YouTube' }).fill('test');
  await guest.getByRole('button', { name: 'ค้นหา', exact: true }).click();
  await guest.locator('.song-card').nth(4).getByRole('button', { name: 'เพิ่มลงคิว', exact: true }).click();
  await expect(guest.locator('.library-row')).toContainText('PENDING');
  await page.goto('/admin/requests');
  await expect(page.locator('.library-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.locator('.library-row')).toContainText('APPROVED');
  // Reconnect recues in paused state, without historical command replay.
  await player.reload();
  await expect(player.getByText('CONNECTED', { exact: true })).toBeVisible();
  await expect(page.locator('.now-playing .state-tag')).toHaveText('PAUSED');
  const replacementContext = await browser.newContext();
  const replacement = await replacementContext.newPage();
  await replacement.goto('/player/main');
  await expect(replacement.getByRole('button', { name: 'ใช้จอนี้แทน / Use this screen' })).toBeVisible();
  await expect(player.getByText('CONNECTED', { exact: true })).toBeVisible();
  await replacement.getByRole('button', { name: 'ใช้จอนี้แทน / Use this screen' }).click();
  await expect(replacement.getByText('CONNECTED', { exact: true })).toBeVisible();
  await expect(player.locator('.player-header .offline-dot')).toHaveText('OFFLINE');
  await replacementContext.close();
  await playerContext.close();
  await expect(page.locator('.now-playing .offline-dot')).toHaveText('OFFLINE');
  await page.screenshot({ path: `${screenshotDir}/admin-player-offline.png`, fullPage: false });
  expect(errors).toEqual([]);
  await guestContext.close();
  times.sort((a, b) => a - b);
  writeFileSync(
    'docs/browser-metrics.json',
    JSON.stringify(
      {
        date: new Date().toISOString(),
        environment: 'Windows local Edge headless, silent mock, separate contexts',
        samples: times.length,
        uiRoundTripMs: times,
        p95Ms: times[Math.ceil(times.length * 0.95) - 1],
        note: 'Click through UI state and APPLIED acknowledgement; not YouTube startup or physical LAN latency.',
      },
      null,
      2,
    ),
  );
});

test('unauthorized and cross-origin Socket.IO handshakes fail', async ({ page }) => {
  await page.goto('/player/main');
  await expect(page.getByText('CONNECTED', { exact: true })).toBeVisible();
  expect((await page.request.get('/api/v1/settings')).status()).toBe(401);
  const response = await page.request.post('/api/v1/rooms/main/pair/confirm', {
    headers: { Origin: 'https://evil.test' },
    data: { code: '12345678' },
  });
  expect(response.status()).toBe(403);
});
test('public room opens immediately with no username/password and its Player connects', async ({
  browser,
  page,
}) => {
  const origin = 'http://127.0.0.1:3111';
  await page.goto(`${origin}/admin`);
  await expect(page.getByRole('heading', { name: 'คืนนี้ อยากร้องเพลงอะไร?' })).toBeVisible();
  await expect(page.locator('input[type=password]')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'ชื่อผู้ใช้ / Username' })).toHaveCount(0);
  await expect(page.locator('.provider-badge')).toContainText('PUBLIC');
  const context = await browser.newContext();
  const player = await context.newPage();
  const controllerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const controller = await controllerContext.newPage();
  try {
    await controller.goto(`${origin}/admin`);
    const monitor = controller.getByRole('region', { name: 'จอที่กำลังเล่น', exact: true });
    await expect(monitor.getByText('ยังไม่มีเพลงบนจอ', { exact: true })).toBeVisible();
    await player.goto(`${origin}/player/main`);
    await expect(player.getByText('CONNECTED', { exact: true })).toBeVisible();
    await page.getByRole('textbox', { name: 'ค้นหาเพลงหรือลิงก์ YouTube' }).fill('test');
    await page.getByRole('button', { name: 'ค้นหา', exact: true }).click();
    await page.locator('.song-card').first().getByRole('button', { name: 'เพิ่มลงคิว', exact: true }).click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.locator('.now-playing .state-tag')).toHaveText('PLAYING');
    await expect(monitor.locator('h2')).toContainText('ทดสอบระบบ 1');
    await expect(monitor.getByRole('status')).toHaveText('กำลังเล่นบนจอ Player');
    await expect(monitor.locator('.monitor-preview')).toBeVisible();
    await controller.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.locator('.now-playing .state-tag')).toHaveText('PAUSED');
    await expect(monitor.getByRole('status')).toHaveText('พักการเล่นอยู่');
    await context.close();
    await expect(monitor.getByRole('status')).toHaveText('Player ออฟไลน์ · รอจอเชื่อมต่ออีกครั้ง');
    expect(await controller.locator('iframe').count()).toBe(0);
    expect(await controller.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
      true,
    );
    await page.goto(`${origin}/admin/settings`);
    await expect(page.locator('input[type=password]')).toHaveCount(0);
  } finally {
    await context.close();
    await controllerContext.close();
  }
});
