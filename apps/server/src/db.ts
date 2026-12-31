import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Metadata, Settings } from '../../../packages/shared/src/schema.js';
export class Store {
  db: DatabaseSync;
  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.db = new DatabaseSync(path.join(dir, 'karaoke.sqlite'));
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    this.tx(() => this.db.exec(readFileSync(path.resolve('migrations/001.sql'), 'utf8')));
    const settings: Settings = {
      locale: 'th',
      repeat: 'off',
      autoNext: true,
      guestEnabled: false,
      guestPin: '',
      volume: 70,
      muted: false,
    };
    this.run('INSERT OR IGNORE INTO rooms(id,settings) VALUES(?,?)', 'main', JSON.stringify(settings));
    this.run(
      "UPDATE rooms SET desired='PAUSED', actual=CASE WHEN current_id IS NULL THEN 'WAITING' ELSE 'RESTORE_PAUSED' END, epoch=epoch+1",
    );
    this.run("UPDATE command_log SET status='TIMEOUT' WHERE status IN ('DISPATCHED','ACKED')");
    this.cleanup();
  }
  run(sql: string, ...args: any[]) {
    return this.db.prepare(sql).run(...args);
  }
  get<T = any>(sql: string, ...args: any[]): T | undefined {
    return this.db.prepare(sql).get(...args) as T | undefined;
  }
  all<T = any>(sql: string, ...args: any[]): T[] {
    return this.db.prepare(sql).all(...args) as T[];
  }
  tx<T>(fn: () => T): T {
    if (this.db.isTransaction) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      this.db.exec('COMMIT');
      return value;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  metadata(ref: string): Metadata | null {
    const row = this.get('SELECT json FROM metadata WHERE ref=? AND expires_at>?', ref, Date.now());
    return row ? JSON.parse(row.json) : null;
  }
  saveMetadata(m: Metadata) {
    this.run('INSERT OR REPLACE INTO metadata VALUES(?,?,?)', m.ref, JSON.stringify(m), m.expiresAt);
  }
  cleanup() {
    this.run('DELETE FROM metadata WHERE expires_at<=?', Date.now());
    this.run('DELETE FROM sessions WHERE expiry<=?', Date.now());
    this.run('DELETE FROM command_log WHERE created_at<?', Date.now() - 7 * 86400000);
    this.run('DELETE FROM requests WHERE created_at<?', Date.now() - 7 * 86400000);
    this.run('DELETE FROM quota WHERE day<?', new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10));
  }
  close() {
    this.db.close();
  }
}
