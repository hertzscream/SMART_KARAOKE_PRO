import { createApp } from './app.js';
import { configuration } from './config.js';
import { mkdirSync, openSync, closeSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const config = configuration();
mkdirSync(config.DATA_DIR, { recursive: true });
const lockPath = path.join(config.DATA_DIR, 'server.lock');
const lock = openSync(lockPath, 'wx', 0o600);
writeFileSync(lock, JSON.stringify({ pid: process.pid, entry: fileURLToPath(import.meta.url) }));
const { app } = await createApp(config);
try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (e) {
  closeSync(lock);
  unlinkSync(lockPath);
  await app.close();
  throw e;
}
const stopToken = randomBytes(32).toString('hex');
const pipeName = `smart-karaoke-${randomBytes(12).toString('hex')}`;
const pipePath =
  process.platform === 'win32' ? `\\\\.\\pipe\\${pipeName}` : path.join(config.DATA_DIR, `${pipeName}.sock`);
const pipe = createServer((client) => {
  let data = '';
  client.setTimeout(2000, () => client.destroy());
  client.on('data', (chunk) => {
    data += chunk.toString();
    if (data.length > 512) {
      client.destroy();
      return;
    }
    if (data.includes('\n')) {
      if (data.trim() === stopToken) {
        client.end('stopping\n', () => {
          void stop();
        });
      } else client.destroy();
    }
  });
});
await new Promise<void>((resolve, reject) => {
  pipe.once('error', reject);
  pipe.listen(pipePath, resolve);
});
const runtimePath = path.join(config.DATA_DIR, 'runtime.json');
writeFileSync(
  runtimePath,
  JSON.stringify({
    pid: process.pid,
    entry: fileURLToPath(import.meta.url),
    pipeName,
    stopToken,
    startedAt: new Date().toISOString(),
  }),
  { mode: 0o600 },
);
app.log.info({ url: config.origin, provider: config.YOUTUBE_PROVIDER }, 'SMART KARAOKE PRO ready');
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  pipe.close();
  await app.close();
  closeSync(lock);
  for (const file of [runtimePath, lockPath]) if (existsSync(file)) unlinkSync(file);
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
