import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { passwordHash } from '../apps/server/src/auth.js';
const dir = path.resolve(process.env.DATA_DIR ?? './data');
const runtimeDir = path.resolve(process.env.RUNTIME_DIR ?? dir);
if (
  [dir, runtimeDir].some(
    (root) => existsSync(path.join(root, 'server.lock')) || existsSync(path.join(root, 'runtime.json')),
  )
)
  throw new Error('Stop this app and resolve its lock before resetting credentials');
const username = process.argv[2];
if (!username || !/^[a-zA-Z0-9_.-]{3,40}$/.test(username))
  throw new Error('Specify the local admin username');
let password = '';
for await (const chunk of process.stdin) {
  password += chunk.toString();
  if (password.length > 132) throw new Error('Password input too long');
}
password = password.replace(/\r?\n$/, '');
if (password.length < 12 || password.length > 128) throw new Error('Password must contain 12–128 characters');
const encoded = await passwordHash(password);
password = '';
const db = new DatabaseSync(path.join(dir, 'karaoke.sqlite'));
try {
  db.exec('BEGIN IMMEDIATE');
  const result = db
    .prepare("UPDATE users SET password_hash=? WHERE username=? AND role='admin'")
    .run(encoded, username);
  if (!result.changes) throw new Error('Admin username not found');
  db.exec('DELETE FROM sessions; UPDATE devices SET revoked=1; COMMIT;');
  console.log('Local password reset complete. All sessions and paired Players revoked.');
} catch (e) {
  if (db.isTransaction) db.exec('ROLLBACK');
  throw e;
} finally {
  db.close();
}
