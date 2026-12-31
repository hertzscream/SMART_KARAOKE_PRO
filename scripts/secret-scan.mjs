import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
  encoding: 'utf8',
})
  .trim()
  .split(/\r?\n/)
  .filter(Boolean);
const forbidden =
  /^(?:\.env(?!\.example$)|data\/|backups\/|logs\/|node_modules\/)|\.(?:pem|key|sqlite|db)(?:-|$)/;
const patterns = [
  ['Google API key', new RegExp('AI' + 'za[0-9A-Za-z_-]{30,}')],
  ['GitHub token', new RegExp('gh' + '[pousr]_[A-Za-z0-9]{25,}')],
  ['Private key', new RegExp('-----BEGIN ' + '(?:RSA |EC |OPENSSH )?PRIVATE KEY-----')],
];
let failed = false;
function inspect(file) {
  if (!existsSync(file) || /\.(?:png|jpg|jpeg|ico|woff2?)$/.test(file)) return;
  const text = readFileSync(file, 'utf8');
  for (const [label, regex] of patterns)
    if (regex.test(text)) {
      console.error(`${label} detected in ${file}; value suppressed`);
      failed = true;
    }
}
for (const file of files) {
  if (forbidden.test(file)) {
    console.error(`Forbidden repository path: ${file}`);
    failed = true;
  }
  inspect(file);
}
function inspectBuild(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) inspectBuild(file);
    else inspect(file);
  }
}
inspectBuild('dist/web');
if (failed) process.exitCode = 1;
else
  console.log(
    'Secret pattern/path scan passed for repository candidates and browser build. Manual staged-diff review remains required.',
  );
