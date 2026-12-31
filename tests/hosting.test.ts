import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { configuration } from '../apps/server/src/config.js';
import { createApp } from '../apps/server/src/app.js';
import { Store } from '../apps/server/src/db.js';
import { acquireRuntimeLock } from '../apps/server/src/runtime.js';

describe('hosted HTTPS startup and first admin', () => {
  const env = {
    NODE_ENV: 'production',
    HOST: '0.0.0.0',
    TRUST_PROXY: 'true',
    RAILWAY_PUBLIC_DOMAIN: 'karaoke-test.up.railway.app',
  };
  it('detects the generated HTTPS origin and keeps credentials out of public setup', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'skp-host-'));
    const config = configuration({
      ...env,
      DATA_DIR: dir,
      INITIAL_ADMIN_USERNAME: 'host-admin',
      INITIAL_ADMIN_PASSWORD: 'fixture-only-host-passphrase',
    });
    const ctx = await createApp(config, false);
    const headers = { host: 'karaoke-test.up.railway.app', origin: config.origin };
    try {
      expect(config.origin).toBe('https://karaoke-test.up.railway.app');
      const me = await ctx.app.inject({ url: '/api/v1/auth/me', headers, remoteAddress: '127.0.0.1' });
      expect(me.json().setupRequired).toBe(false);
      expect(me.json().setupAllowed).toBe(false);
      expect(me.body).not.toContain('fixture-only-host-passphrase');
      const login = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers,
        payload: { username: 'host-admin', password: 'fixture-only-host-passphrase' },
      });
      expect(login.statusCode).toBe(200);
      expect(login.cookies.find((c) => c.name === 'skp_session')!.secure).toBe(true);
      const cookie = login.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
      expect(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/v1/rooms/main/player/connect',
            headers,
            payload: {},
          })
        ).statusCode,
      ).toBe(401);
      expect(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/v1/rooms/main/player/connect',
            headers: { ...headers, cookie, 'x-csrf-token': login.json().csrf },
            payload: {},
          })
        ).statusCode,
      ).toBe(200);
    } finally {
      await ctx.app.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('fails closed without hosted admin credentials and never overwrites an existing admin', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'skp-host-init-'));
    try {
      await expect(createApp(configuration({ ...env, DATA_DIR: dir }), false)).rejects.toThrow(
        'First hosted startup requires',
      );
      const initial = await createApp(
        configuration({
          ...env,
          DATA_DIR: dir,
          INITIAL_ADMIN_USERNAME: 'host-admin',
          INITIAL_ADMIN_PASSWORD: 'fixture-only-host-passphrase',
        }),
        false,
      );
      const encoded = initial.store.get('SELECT password_hash FROM users')!.password_hash;
      await initial.app.close();
      const restarted = await createApp(
        configuration({
          ...env,
          DATA_DIR: dir,
          INITIAL_ADMIN_USERNAME: 'changed-name',
          INITIAL_ADMIN_PASSWORD: 'different-fixture-passphrase',
        }),
        false,
      );
      expect(restarted.store.get('SELECT password_hash FROM users')!.password_hash).toBe(encoded);
      expect(restarted.store.all('SELECT id FROM users')).toHaveLength(1);
      await restarted.app.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('supports explicit custom domains and Render without trusting request headers as config', () => {
    expect(configuration({ ...env, PUBLIC_BASE_URL: 'https://room.example.test' }).origin).toBe(
      'https://room.example.test',
    );
    expect(
      configuration({
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        TRUST_PROXY: 'true',
        RENDER: 'true',
        RENDER_EXTERNAL_URL: 'https://room.onrender.com',
      }).origin,
    ).toBe('https://room.onrender.com');
    expect(() => configuration({ ...env, RAILWAY_PUBLIC_DOMAIN: '' })).toThrow('LAN requires');
  });
  it('refuses to run a Railway service with an ephemeral database', () => {
    expect(() => configuration({ ...env, RAILWAY_SERVICE_ID: 'test-service' })).toThrow('persistent volume');
    expect(() =>
      configuration({
        ...env,
        RAILWAY_SERVICE_ID: 'test-service',
        RAILWAY_VOLUME_MOUNT_PATH: './data',
        DATA_DIR: './outside',
        BACKUP_DIR: './data/backups',
        LOG_DIR: './data/logs',
      }),
    ).toThrow('persistent volume');
    expect(
      configuration({
        ...env,
        RAILWAY_SERVICE_ID: 'test-service',
        RAILWAY_VOLUME_MOUNT_PATH: './data',
        DATA_DIR: './data/db',
        BACKUP_DIR: './data/backups',
        LOG_DIR: './data/logs',
      }).secureCookie,
    ).toBe(true);
  });
});
describe('container restart locks', () => {
  it('refuses a live instance and releases only its own lock', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'skp-lock-'));
    const lock = acquireRuntimeLock(dir, 'test-entry');
    try {
      expect(() => acquireRuntimeLock(dir, 'test-entry')).toThrow('already running');
      expect(JSON.parse(readFileSync(path.join(dir, 'server.lock'), 'utf8')).pid).toBe(process.pid);
    } finally {
      lock.release();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('recovers a previous container PID incarnation and refuses unknown lock ownership', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'skp-lock-old-'));
    try {
      writeFileSync(
        path.join(dir, 'server.lock'),
        JSON.stringify({ pid: process.pid, entry: 'test-entry', runId: 'previous-incarnation' }),
      );
      const lock = acquireRuntimeLock(dir, 'test-entry');
      lock.release();
      writeFileSync(path.join(dir, 'server.lock'), JSON.stringify({ pid: process.pid, entry: 'other-app' }));
      expect(() => acquireRuntimeLock(dir, 'test-entry')).toThrow('ownership');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('preserves SQLite state while runtime files use separate ephemeral storage', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'skp-host-data-'));
    const data = path.join(dir, 'persistent');
    const runtime = path.join(dir, 'runtime');
    try {
      const store = new Store(data);
      store.run('INSERT INTO favorites VALUES(?,?)', 'demo-1', Date.now());
      store.close();
      const lock = acquireRuntimeLock(runtime, 'test-entry');
      lock.release();
      const restarted = new Store(data);
      expect(restarted.all('SELECT * FROM favorites')).toHaveLength(1);
      restarted.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
