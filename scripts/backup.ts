import { DatabaseSync, backup } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, chmodSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
export async function backupDatabase(sourceDir: string, outputDir: string) {
  mkdirSync(outputDir, { recursive: true });
  const file = path.join(outputDir, `karaoke-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
  const source = new DatabaseSync(path.join(sourceDir, 'karaoke.sqlite'), { readOnly: true });
  try {
    await backup(source, file);
  } finally {
    source.close();
  }
  const copy = new DatabaseSync(file);
  let schema: unknown;
  try {
    // Restore must never resurrect API data, devices or bearer sessions.
    copy.exec(
      'DELETE FROM metadata; DELETE FROM sessions; DELETE FROM devices; DELETE FROM requests; VACUUM;',
    );
    if (copy.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok')
      throw new Error('Backup integrity failed');
    schema = copy.prepare('SELECT MAX(version) AS n FROM schema_migrations').get()?.n;
    copy.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE;');
  } finally {
    copy.close();
  }
  const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
  writeFileSync(
    `${file}.json`,
    JSON.stringify(
      {
        version: '0.1.0',
        schema,
        createdAt: new Date().toISOString(),
        sha256: digest,
        metadataIncluded: false,
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  chmodSync(file, 0o600);
  // Seven day maximum retention. Keep backups on restricted local storage.
  for (const name of readdirSync(outputDir))
    if (
      /^karaoke-.*\.sqlite(?:\.json)?$/.test(name) &&
      statSync(path.join(outputDir, name)).mtimeMs < Date.now() - 7 * 86400000
    )
      rmSync(path.join(outputDir, name));
  return file;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const file = await backupDatabase(
    path.resolve(process.env.DATA_DIR ?? './data'),
    path.resolve(process.env.BACKUP_DIR ?? './backups'),
  );
  console.log(`Verified backup: ${file}`);
}
