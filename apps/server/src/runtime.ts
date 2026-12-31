import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const runId = randomUUID();
export function acquireRuntimeLock(directory: string, entry: string) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, 'server.lock');
  if (existsSync(file)) {
    const prior = JSON.parse(readFileSync(file, 'utf8'));
    if (!Number.isInteger(prior.pid) || prior.pid < 1 || prior.entry !== entry)
      throw new Error('Runtime lock ownership cannot be verified');
    let live = true;
    // PID 1 is reused in containers. A different per-process runId identifies a prior incarnation.
    if (prior.pid === process.pid && prior.runId !== runId) live = false;
    else {
      try {
        process.kill(prior.pid, 0);
      } catch (err: any) {
        if (err.code === 'ESRCH') live = false;
        else throw err;
      }
    }
    if (live) throw new Error('Application is already running or its lock owner is still alive');
    unlinkSync(file);
  }
  const descriptor = openSync(file, 'wx', 0o600);
  writeFileSync(descriptor, JSON.stringify({ pid: process.pid, entry, runId }));
  let released = false;
  return {
    release() {
      if (released) return;
      released = true;
      closeSync(descriptor);
      if (existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).runId === runId) unlinkSync(file);
    },
  };
}
