import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../apps/server/src/app.js';
import { configuration } from '../apps/server/src/config.js';
import { PUBLIC_CONTROLLER_ID } from '../apps/server/src/auth.js';
describe('explicit public room without username or password', () => {
  const base = {
    NODE_ENV: 'production',
    HOST: '0.0.0.0',
    TRUST_PROXY: 'true',
    PUBLIC_BASE_URL: 'https://public-room.example.test',
    ACCESS_MODE: 'public',
  };
  const host = { host: 'public-room.example.test', origin: 'https://public-room.example.test' };
  it('issues a scoped browser session automatically and permits controls with CSRF', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'skp-public-'));
    const ctx = await createApp(configuration({ ...base, DATA_DIR: dir }), false);
    try {
      const me = await ctx.app.inject({ url: '/api/v1/auth/me', headers: host });
      expect(me.statusCode).toBe(200);
      expect(me.json().user.public).toBe(true);
      expect(me.json().setupRequired).toBe(false);
      const cookie = me.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
      expect(me.cookies[0].httpOnly).toBe(true);
      expect(me.cookies[0].secure).toBe(true);
      const headers = { ...host, cookie, 'x-csrf-token': me.json().csrf };
      expect(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/v1/rooms/main/queue',
            headers,
            payload: { ref: 'demo-1' },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/v1/rooms/main/player/connect',
            headers,
            payload: {},
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/v1/rooms/main/queue',
            headers: { ...headers, 'x-csrf-token': 'wrong' },
            payload: { ref: 'demo-2' },
          })
        ).statusCode,
      ).toBe(403);
      expect((await ctx.app.inject({ url: '/api/v1/settings', headers })).body).not.toContain(
        'YOUTUBE_API_KEY',
      );
      expect(
        (await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/change-password', headers, payload: {} }))
          .statusCode,
      ).toBe(409);
      expect(
        (
          await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: host, payload: {} })
        ).json().code,
      ).toBe('PUBLIC_ROOM_NO_LOGIN_REQUIRED');
    } finally {
      await ctx.app.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('does not retain public session authority when changed back to private mode', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'skp-private-switch-'));
    try {
      const pub = await createApp(configuration({ ...base, DATA_DIR: dir }), false);
      const me = await pub.app.inject({ url: '/api/v1/auth/me', headers: host });
      const cookie = me.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
      await pub.app.close();
      const priv = await createApp(
        configuration({
          ...base,
          ACCESS_MODE: 'private',
          DATA_DIR: dir,
          INITIAL_ADMIN_USERNAME: 'new-owner',
          INITIAL_ADMIN_PASSWORD: 'fixture-private-owner-passphrase',
        }),
        false,
      );
      try {
        expect(priv.store.all('SELECT * FROM users WHERE id<>?', PUBLIC_CONTROLLER_ID)).toHaveLength(1);
        expect(
          (await priv.app.inject({ url: '/api/v1/settings', headers: { ...host, cookie } })).statusCode,
        ).toBe(401);
        expect(
          (await priv.app.inject({ url: '/api/v1/auth/me', headers: { ...host, cookie } })).json().user,
        ).toBeNull();
      } finally {
        await priv.app.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
