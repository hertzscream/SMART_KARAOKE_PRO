import { describe, expect, it } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../apps/server/src/app.js';
import { configuration } from '../apps/server/src/config.js';
import { hash, token } from '../apps/server/src/auth.js';

function connect(url: string, cookies: string, auth: any, origin = url): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = io(url, {
      transports: ['websocket'],
      reconnection: false,
      timeout: 2000,
      extraHeaders: { Origin: origin, Cookie: cookies },
      auth,
    });
    s.once('connect', () => resolve(s));
    s.once('connect_error', (e) => {
      s.close();
      reject(e);
    });
  });
}
describe('real Socket.IO transport authentication', () => {
  it('rejects forged roles/origins and duplicate active devices; revoked sessions disconnect', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'skp-socket-'));
    const url = 'http://127.0.0.1:3129';
    const ctx = await createApp(
      configuration({ NODE_ENV: 'test', PORT: '3129', PUBLIC_BASE_URL: url, DATA_DIR: dir }),
      false,
    );
    const sockets: Socket[] = [];
    try {
      await ctx.app.listen({ host: '127.0.0.1', port: 3129 });
      const deviceToken = token();
      const sessionToken = token();
      const csrf = token();
      ctx.store.run("INSERT INTO users VALUES('test-user','test-admin','not-used','admin')");
      ctx.store.run(
        'INSERT INTO sessions VALUES(?,?,?,?)',
        hash(sessionToken),
        'test-user',
        csrf,
        Date.now() + 60000,
      );
      ctx.store.run("INSERT INTO devices VALUES('test-device',?,'main',0)", hash(deviceToken));
      await expect(connect(url, '', { role: 'player' })).rejects.toThrow('PAIR_REQUIRED');
      await expect(connect(url, `skp_session=${sessionToken}`, { csrf: 'forged' })).rejects.toThrow(
        'UNAUTHORIZED',
      );
      await expect(
        connect(url, `skp_session=${sessionToken}`, { csrf }, 'https://evil.test'),
      ).rejects.toThrow();
      const admin = await connect(url, `skp_session=${sessionToken}`, { csrf });
      sockets.push(admin);
      const player = await connect(url, `skp_device=${deviceToken}`, { role: 'player' });
      sockets.push(player);
      await expect(connect(url, `skp_device=${deviceToken}`, { role: 'player' })).rejects.toThrow(
        'PLAYER_ALREADY_ACTIVE',
      );
      const epoch = ctx.engine.room().epoch;
      admin.emit('player:state', { epoch, itemId: null, state: 'PLAYING' });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(ctx.engine.room().actual).not.toBe('PLAYING');
      player.emit('player:state', { epoch: epoch - 1, itemId: null, state: 'PLAYING' });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(ctx.engine.room().actual).not.toBe('PLAYING');
      ctx.store.run('DELETE FROM sessions');
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Revoked session remained connected')), 2500);
        admin.once('disconnect', () => {
          clearTimeout(timeout);
          resolve();
        });
      });
      expect(admin.connected).toBe(false);
    } finally {
      sockets.forEach((s) => s.close());
      await ctx.app.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
