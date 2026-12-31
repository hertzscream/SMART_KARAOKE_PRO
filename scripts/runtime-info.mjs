import path from 'node:path';
console.log(
  JSON.stringify({
    dataDir: path.resolve(process.env.DATA_DIR ?? './data'),
    backupDir: path.resolve(process.env.BACKUP_DIR ?? './backups'),
    url: process.env.PUBLIC_BASE_URL ?? 'http://127.0.0.1:3000',
    host: process.env.HOST ?? '127.0.0.1',
    port: Number(process.env.PORT ?? 3000),
  }),
);
