import { spawn } from 'node:child_process';
import { chownSync, chmodSync, mkdirSync, realpathSync } from 'node:fs';
import path from 'node:path';

const roots = ['/var/data', '/tmp/smart-karaoke'];
const inside = (root, value) => value === root || value.startsWith(`${root}/`);
const directories = [
  process.env.DATA_DIR,
  process.env.BACKUP_DIR,
  process.env.LOG_DIR,
  process.env.RUNTIME_DIR,
];
for (const root of roots) mkdirSync(root, { recursive: true, mode: 0o700 });
for (const directory of directories) {
  if (!directory || !roots.some((root) => inside(root, path.resolve(directory))))
    throw new Error('Container directories must use the dedicated data/runtime roots');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!roots.some((root) => inside(root, realpathSync(directory))))
    throw new Error('Container storage path resolves outside dedicated roots');
}
if (process.getuid?.() === 0) {
  for (const directory of [...roots, ...directories]) {
    chownSync(directory, 1000, 1000);
    chmodSync(directory, 0o700);
  }
  process.setgroups([]);
  process.setgid(1000);
  process.setuid(1000);
}
const operations = {
  serve: 'dist/server/apps/server/src/index.js',
  backup: 'dist/server/scripts/backup.js',
  restore: 'dist/server/scripts/restore.js',
  'reset-password': 'dist/server/scripts/reset-password.js',
};
const operation = process.argv[2] ?? 'serve';
if (!Object.hasOwn(operations, operation)) throw new Error('Unsupported container operation');
const child = spawn(process.execPath, [operations[operation], ...process.argv.slice(3)], {
  stdio: 'inherit',
});
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    child.kill(signal);
  });
child.on('error', () => process.exit(1));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
