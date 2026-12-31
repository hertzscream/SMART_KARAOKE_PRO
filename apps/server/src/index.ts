import { createApp } from './app.js';
import { configuration } from './config.js';
import { writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireRuntimeLock } from './runtime.js';
const config = configuration();
const lock = acquireRuntimeLock(config.RUNTIME_DIR, fileURLToPath(import.meta.url));
let context: Awaited<ReturnType<typeof createApp>>;
try {
  context = await createApp(config);
} catch (err) {
  lock.release();
  throw err;
}
const { app } = context;
try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (e) {
  lock.release();
  await app.close();
  throw e;
}
const stopToken = randomBytes(32).toString('hex');
const pipeName = `smart-karaoke-${randomBytes(12).toString('hex')}`;
const pipePath =
  process.platform === 'win32'
    ? `\\\\.\\pipe\\${pipeName}`
    : path.join(config.RUNTIME_DIR, `${pipeName}.sock`);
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
try {
  await new Promise<void>((resolve, reject) => {
    pipe.once('error', reject);
    pipe.listen(pipePath, resolve);
  });
} catch (err) {
  await app.close();
  lock.release();
  throw err;
}
const runtimePath = path.join(config.RUNTIME_DIR, 'runtime.json');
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
  lock.release();
  if (existsSync(runtimePath)) unlinkSync(runtimePath);
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
