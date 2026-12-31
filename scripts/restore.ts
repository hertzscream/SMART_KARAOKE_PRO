import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { backupDatabase } from './backup.js';
export async function restoreDatabase(file: string, dataDir: string, backupDir: string) {
  const runtimeDir = path.resolve(process.env.RUNTIME_DIR ?? dataDir);
  if (
    [dataDir, runtimeDir].some(
      (dir) => existsSync(path.join(dir, 'runtime.json')) || existsSync(path.join(dir, 'server.lock')),
    )
  )
    throw new Error('Stop the app and resolve its lock before restore');
  const manifest = JSON.parse(readFileSync(`${file}.json`, 'utf8'));
  if (
    manifest.schema !== 1 ||
    manifest.metadataIncluded !== false ||
    createHash('sha256').update(readFileSync(file)).digest('hex') !== manifest.sha256
  )
    throw new Error('Unsupported schema or backup checksum mismatch');
  const input = new DatabaseSync(file, { readOnly: true });
  try {
    if (input.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok')
      throw new Error('Backup corrupt');
  } finally {
    input.close();
  }
  mkdirSync(dataDir, { recursive: true });
  const target = path.join(dataDir, 'karaoke.sqlite');
  const rollback = existsSync(target) ? await backupDatabase(dataDir, backupDir) : null;
  const staged = path.join(dataDir, 'restore-staged.sqlite');
  copyFileSync(file, staged);
  const check = new DatabaseSync(staged);
  try {
    check.exec(
      "DELETE FROM metadata; DELETE FROM sessions; DELETE FROM devices; DELETE FROM requests; UPDATE rooms SET desired='PAUSED', actual='RESTORE_PAUSED', epoch=epoch+1;",
    );
    if (check.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok')
      throw new Error('Restored DB failed integrity');
  } finally {
    check.close();
  }
  // The app is stopped. Retired WAL/SHM files must not be reused with the replacement.
  if (existsSync(target)) {
    const old = new DatabaseSync(target);
    try {
      old.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } finally {
      old.close();
    }
    renameSync(target, `${target}.before-restore`);
  }
  try {
    renameSync(staged, target);
  } catch (e) {
    if (existsSync(`${target}.before-restore`)) renameSync(`${target}.before-restore`, target);
    throw e;
  }
  for (const suffix of ['-wal', '-shm', '.before-restore'])
    if (existsSync(target + suffix)) rmSync(target + suffix);
  return { rollback };
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const file = process.argv[2];
  if (!file || process.argv[3] !== '--confirm-overwrite')
    throw new Error('Usage: restore.ts <backup.sqlite> --confirm-overwrite (app stopped)');
  const result = await restoreDatabase(
    path.resolve(file),
    path.resolve(process.env.DATA_DIR ?? './data'),
    path.resolve(process.env.BACKUP_DIR ?? './backups'),
  );
  console.log(`Restore verified. Rollback: ${result.rollback ?? 'new database'}. Sign in and pair again.`);
}
