import path from 'node:path';
import { z } from 'zod';
export function configuration(env = process.env) {
  const c = z
    .object({
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
      HOST: z.string().default('127.0.0.1'),
      PORT: z.coerce.number().int().min(1).max(65535).default(3000),
      PUBLIC_BASE_URL: z.url().default('http://127.0.0.1:3000'),
      DATA_DIR: z.string().default('./data'),
      BACKUP_DIR: z.string().default('./backups'),
      LOG_DIR: z.string().default('./logs'),
      RUNTIME_DIR: z.string().optional(),
      ACCESS_MODE: z.enum(['private', 'public']).default('private'),
      INITIAL_ADMIN_USERNAME: z.string().default(''),
      INITIAL_ADMIN_PASSWORD: z.string().default(''),
      YOUTUBE_PROVIDER: z.enum(['mock', 'youtube']).default('mock'),
      YOUTUBE_API_KEY: z.string().default(''),
      TRUST_PROXY: z.enum(['true', 'false']).default('false'),
      SEARCH_DAILY_BUDGET: z.coerce.number().int().min(1).max(100000).default(100),
    })
    .parse({
      ...env,
      PUBLIC_BASE_URL:
        env.PUBLIC_BASE_URL ||
        (env.RENDER === 'true' ? env.RENDER_EXTERNAL_URL : undefined) ||
        (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : undefined),
    });
  const origin = new URL(c.PUBLIC_BASE_URL).origin;
  const localOrigin = ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname);
  if (env.RAILWAY_SERVICE_ID) {
    const mount = env.RAILWAY_VOLUME_MOUNT_PATH;
    if (!mount) throw new Error('Railway requires a persistent volume before startup');
    for (const directory of [c.DATA_DIR, c.BACKUP_DIR, c.LOG_DIR]) {
      const relative = path.relative(path.resolve(mount), path.resolve(directory));
      if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative))
        throw new Error('Railway data, backups and logs must stay on the persistent volume');
    }
  }
  const local = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(c.HOST);
  if (!local && (c.NODE_ENV !== 'production' || !origin.startsWith('https://') || c.TRUST_PROXY !== 'true'))
    throw new Error('LAN requires production and trusted HTTPS reverse proxy');
  if (
    c.NODE_ENV === 'production' &&
    !origin.startsWith('https://') &&
    !(local && ['127.0.0.1', 'localhost'].includes(new URL(origin).hostname))
  )
    throw new Error('Production requires HTTPS');
  if (c.YOUTUBE_PROVIDER === 'youtube' && !c.YOUTUBE_API_KEY)
    throw new Error('Configure YOUTUBE_API_KEY on server');
  const publicRoot = path.resolve('dist/web');
  for (const directory of [c.DATA_DIR, c.BACKUP_DIR, c.LOG_DIR, c.RUNTIME_DIR ?? c.DATA_DIR]) {
    const relative = path.relative(publicRoot, path.resolve(directory));
    if (
      relative === '' ||
      (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
    )
      throw new Error('Private application data must stay outside the web root');
  }
  return {
    ...c,
    DATA_DIR: path.resolve(c.DATA_DIR),
    BACKUP_DIR: path.resolve(c.BACKUP_DIR),
    LOG_DIR: path.resolve(c.LOG_DIR),
    RUNTIME_DIR: path.resolve(c.RUNTIME_DIR ?? c.DATA_DIR),
    origin,
    localOrigin,
    secureCookie: origin.startsWith('https://'),
  };
}
export type Config = ReturnType<typeof configuration>;
