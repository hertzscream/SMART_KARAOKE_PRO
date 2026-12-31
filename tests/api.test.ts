import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createApp } from '../apps/server/src/app.js';
import { configuration } from '../apps/server/src/config.js';

describe('HTTP security and persisted library', () => {
  let dir: string;
  let ctx: Awaited<ReturnType<typeof createApp>>;
  let cookies: string;
  let csrf: string;
  const headers = () => ({
    host: '127.0.0.1:3000',
    origin: 'http://127.0.0.1:3000',
    cookie: cookies,
    'x-csrf-token': csrf,
  });
  const req = (method: any, url: string, payload?: any, custom?: any) =>
    ctx.app.inject({
      method,
      url: `/api/v1${url}`,
      headers: custom ?? headers(),
      ...(payload ? { payload } : {}),
      remoteAddress: '127.0.0.1',
    });
  beforeEach(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'skp-api-'));
    ctx = await createApp(configuration({ NODE_ENV: 'test', DATA_DIR: dir }), false);
    cookies = '';
    csrf = '';
    const first = await req('GET', '/auth/me');
    cookies = first.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const setup = await req('POST', '/auth/setup', {
      username: 'test-admin',
      password: 'test-only-passphrase-2026',
    });
    expect(setup.statusCode).toBe(200);
    cookies = setup.cookies
      .filter((c) => c.name === 'skp_session')
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
    csrf = setup.json().csrf;
  });
  afterEach(async () => {
    await ctx.app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  it('rejects missing auth, CSRF, origin, host and cross-room access', async () => {
    expect((await req('GET', '/rooms/main/snapshot', undefined, { host: '127.0.0.1:3000' })).statusCode).toBe(
      401,
    );
    expect(
      (await req('POST', '/rooms/main/queue', { ref: 'demo-1' }, { ...headers(), 'x-csrf-token': 'bad' }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await req(
          'POST',
          '/rooms/main/queue',
          { ref: 'demo-1' },
          { ...headers(), origin: 'https://evil.test' },
        )
      ).statusCode,
    ).toBe(403);
    expect((await req('GET', '/auth/me', undefined, { host: 'evil.test' })).statusCode).toBe(403);
    expect((await req('GET', '/rooms/other/snapshot')).statusCode).toBe(404);
  });
  it('uses HttpOnly cookies, has no default user, and refuses second setup', async () => {
    expect(ctx.store.get('SELECT password_hash FROM users')!.password_hash).toMatch(/^scrypt:/);
    expect(
      (await req('POST', '/auth/setup', { username: 'another', password: 'long-test-password' })).statusCode,
    ).not.toBe(200);
    expect((await req('GET', '/auth/me')).json().csrf).toBe(csrf);
  });
  it('rotates and revokes sessions on password change', async () => {
    const oldCookie = cookies;
    const oldCsrf = csrf;
    const r = await req('POST', '/auth/change-password', {
      current: 'test-only-passphrase-2026',
      password: 'replacement-test-passphrase',
    });
    expect(r.statusCode).toBe(200);
    expect(
      (
        await req('GET', '/auth/me', undefined, { ...headers(), cookie: oldCookie, 'x-csrf-token': oldCsrf })
      ).json().user,
    ).toBeNull();
  });
  it('has mock search and rejects live reference in demo', async () => {
    const search = await req(
      'GET',
      '/youtube/search?q=%E0%B8%97%E0%B8%94%E0%B8%AA%E0%B8%AD%E0%B8%9A&mode=karaoke',
    );
    expect(search.json().items).toHaveLength(8);
    expect(search.json().actualQuery).toContain('คาราโอเกะ');
    expect((await req('POST', '/rooms/main/queue', { ref: 'AbcdefghI_1' })).json().code).toBe(
      'DEMO_REFERENCES_ONLY',
    );
    expect((await req('POST', '/youtube/resolve', { url: 'http://127.0.0.1/private' })).json().code).toBe(
      'INVALID_VIDEO_URL',
    );
  });
  it('saves and enqueues playlists, favorites, and preserves queue on library removal', async () => {
    const p = (await req('POST', '/playlists', { name: 'คืนทดสอบ' })).json();
    await req('POST', `/playlists/${p.id}/items`, { ref: 'demo-1' });
    await req('POST', `/playlists/${p.id}/items`, { ref: 'demo-2', label: 'karaoke' });
    const list = (await req('GET', '/playlists')).json()[0];
    expect(list.items).toHaveLength(2);
    expect(
      (
        await req('PATCH', `/playlists/${p.id}/order`, {
          expectedRevision: list.revision,
          ids: list.items.map((x: any) => x.id).reverse(),
        })
      ).statusCode,
    ).toBe(200);
    expect((await req('POST', `/playlists/${p.id}/enqueue`, {})).json().count).toBe(2);
    expect((await req('POST', `/playlists/${p.id}/enqueue`, {})).statusCode).toBe(409);
    await req('POST', '/favorites', { ref: 'demo-1' });
    expect((await req('GET', '/favorites')).json()).toHaveLength(1);
    await req('DELETE', `/playlists/${p.id}`);
    expect(ctx.engine.snapshot().queue).toHaveLength(2);
  });
  it('pairs with single-use expiring codes and stores only token hashes', async () => {
    const pair = (await req('POST', '/rooms/main/pair/start', {})).json();
    const confirmed = await req('POST', '/rooms/main/pair/confirm', { code: pair.code });
    expect(confirmed.statusCode).toBe(200);
    const device = confirmed.cookies.find((c) => c.name === 'skp_device')!;
    expect(device.httpOnly).toBe(true);
    expect(ctx.store.get('SELECT token_hash FROM devices')!.token_hash).not.toBe(device.value);
    expect((await req('POST', '/rooms/main/pair/confirm', { code: pair.code })).statusCode).toBe(403);
    await req('POST', '/rooms/main/player/revoke', {});
    expect(
      (
        await req('GET', '/rooms/main/player', undefined, {
          ...headers(),
          cookie: `skp_device=${device.value}`,
        })
      ).statusCode,
    ).toBe(401);
  });
  it('connects a local Player without codes or admin credentials and reuses the device grant', async () => {
    const localHeaders = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' };
    const connected = await req('POST', '/rooms/main/player/connect', {}, localHeaders);
    expect(connected.statusCode).toBe(200);
    const device = connected.cookies.find((c) => c.name === 'skp_device')!;
    expect(device.httpOnly).toBe(true);
    const reused = await req(
      'POST',
      '/rooms/main/player/connect',
      {},
      { ...localHeaders, cookie: `skp_device=${device.value}` },
    );
    expect(reused.statusCode).toBe(200);
    expect(ctx.store.all('SELECT id FROM devices WHERE revoked=0')).toHaveLength(1);
    expect(
      (await req('GET', '/settings', undefined, { ...localHeaders, cookie: `skp_device=${device.value}` }))
        .statusCode,
    ).toBe(401);
  });
  it('requires authenticated admin and CSRF for remote or forwarded code-free connection', async () => {
    const h = { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' };
    expect(
      (
        await ctx.app.inject({
          method: 'POST',
          url: '/api/v1/rooms/main/player/connect',
          headers: h,
          payload: {},
          remoteAddress: '192.168.1.50',
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (await req('POST', '/rooms/main/player/connect', {}, { ...h, 'x-forwarded-for': '192.168.1.50' }))
        .statusCode,
    ).toBe(401);
    expect(
      (
        await ctx.app.inject({
          method: 'POST',
          url: '/api/v1/rooms/main/player/connect',
          headers: headers(),
          payload: {},
          remoteAddress: '192.168.1.50',
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (await req('POST', '/rooms/main/player/connect', {}, { ...h, origin: 'https://evil.test' })).statusCode,
    ).toBe(403);
  });
  it('does not silently replace an active Player; explicit code-free takeover revokes the old grant', async () => {
    await req('POST', '/rooms/main/player/connect', {});
    const old = ctx.store.get('SELECT id FROM devices WHERE revoked=0')!.id;
    ctx.engine.connect(
      { id: 'test-active', connected: true, emit: () => {}, disconnect: () => {} } as any,
      old,
    );
    expect((await req('POST', '/rooms/main/player/connect', {})).statusCode).toBe(409);
    expect((await req('POST', '/rooms/main/player/connect', { takeover: true })).statusCode).toBe(200);
    expect(ctx.store.get('SELECT revoked FROM devices WHERE id=?', old)!.revoked).toBe(1);
    expect(ctx.engine.online()).toBe(false);
  });
  it('guest is disabled by default and cannot use admin APIs', async () => {
    expect((await req('POST', '/rooms/main/guest', { pin: '' })).statusCode).toBe(403);
    await req('PATCH', '/settings', { guestEnabled: true, guestPin: '1234' });
    const guest = await req('POST', '/rooms/main/guest', { pin: '1234' });
    const gc = guest.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const gh = { ...headers(), cookie: gc, 'x-csrf-token': '' };
    expect(
      (await req('POST', '/rooms/main/commands', { commandId: crypto.randomUUID(), type: 'PLAY' }, gh))
        .statusCode,
    ).toBe(401);
    expect((await req('GET', '/settings', undefined, gh)).statusCode).toBe(401);
    const request = await req('POST', '/rooms/main/requests', { ref: 'demo-1', singer: 'ผู้ร้องทดสอบ' }, gh);
    expect(request.statusCode).toBe(200);
    expect((await req('GET', '/rooms/main/requests', undefined, gh)).json()).toHaveLength(1);
    await req('POST', `/rooms/main/requests/${request.json().id}/approve`, {});
    expect(ctx.engine.snapshot().queue).toHaveLength(1);
    expect((await req('POST', `/rooms/main/requests/${request.json().id}/approve`, {})).statusCode).toBe(409);
  });
  it('health does not reveal secrets and readiness requires admin', async () => {
    expect((await ctx.app.inject({ url: '/healthz' })).json()).toEqual({ ok: true });
    expect((await req('GET', '/readyz', undefined, { host: '127.0.0.1:3000' })).statusCode).toBe(401);
  });
  it('expires metadata instead of embedding it into app-owned history/queue', async () => {
    await req('POST', '/rooms/main/queue', { ref: 'demo-1' });
    ctx.store.run('UPDATE metadata SET expires_at=0');
    ctx.store.cleanup();
    expect(ctx.engine.snapshot().queue[0].metadata).toBeNull();
    expect(ctx.engine.snapshot().queue[0].ref).toBe('demo-1');
  });
});
