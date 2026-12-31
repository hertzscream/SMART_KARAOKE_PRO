import { Writable } from 'node:stream';
import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
export function rotatingLog(directory: string) {
  mkdirSync(directory, { recursive: true });
  const file = path.join(directory, 'application.jsonl');
  return new Writable({
    write(chunk, _encoding, done) {
      try {
        if (existsSync(file) && statSync(file).size + chunk.length > 5 * 1024 * 1024) {
          const oldest = `${file}.5`;
          if (existsSync(oldest)) rmSync(oldest);
          for (let i = 4; i >= 1; i--)
            if (existsSync(`${file}.${i}`)) renameSync(`${file}.${i}`, `${file}.${i + 1}`);
          renameSync(file, `${file}.1`);
        }
        appendFileSync(file, chunk, { mode: 0o600 });
        process.stdout.write(chunk);
        done();
      } catch (error) {
        done(error as Error);
      }
    },
  });
}
