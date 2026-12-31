import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../apps/server/src/db.js';
import { backupDatabase } from '../scripts/backup.js';
import { restoreDatabase } from '../scripts/restore.js';
import { demoMetadata } from '../packages/shared/src/schema.js';
describe('consistent backup and explicit restore', () => {
  it('backs up live WAL and restores refs without expired API data or sessions', async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'skp-backup-'));
    const source = path.join(root, 'source');
    const dest = path.join(root, 'restore');
    const backups = path.join(root, 'backups');
    const store = new Store(source);
    try {
      store.saveMetadata(demoMetadata('demo-1'));
      store.run('INSERT INTO favorites VALUES(?,?)', 'demo-1', Date.now());
      const file = await backupDatabase(source, backups);
      expect(JSON.parse(readFileSync(`${file}.json`, 'utf8')).schema).toBe(1);
      await restoreDatabase(file, dest, backups);
      const restored = new Store(dest);
      try {
        expect(restored.all('SELECT * FROM favorites')).toHaveLength(1);
        expect(restored.all('SELECT * FROM metadata')).toHaveLength(0);
        expect(restored.all('SELECT * FROM sessions')).toHaveLength(0);
      } finally {
        restored.close();
      }
      writeFileSync(file, 'tampered');
      await expect(restoreDatabase(file, dest, backups)).rejects.toThrow('checksum');
    } finally {
      store.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
