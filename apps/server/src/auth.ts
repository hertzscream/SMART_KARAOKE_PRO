import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual, randomUUID } from 'node:crypto';
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Store } from './db.js';
import type { Config } from './config.js';
const scrypt = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scryptCallback(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
export const token = () => randomBytes(32).toString('base64url');
export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export const PUBLIC_CONTROLLER_ID = 'public-room-controller';
export class AppError extends Error {
  constructor(
    public code: string,
    public statusCode = 400,
    message = code,
  ) {
    super(message);
  }
}
export async function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt);
  return `scrypt:${salt}:${key.toString('hex')}`;
}
export async function verifyPassword(password: string, stored: string) {
  if (!/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) {
    await scrypt(password, '00000000000000000000000000000000');
    return false;
  }
  const [, salt, expected] = stored.split(':');
  const key = await scrypt(password, salt);
  return expected.length === key.length * 2 && timingSafeEqual(key, Buffer.from(expected, 'hex'));
}
export class Auth {
  constructor(
    public store: Store,
    public config: Config,
  ) {}
  session(raw: string | undefined) {
    if (!raw) return null;
    const session =
      this.store.get(
        'SELECT sessions.*, users.username, users.role FROM sessions JOIN users ON users.id=sessions.user_id WHERE token_hash=? AND expiry>?',
        hash(raw),
        Date.now(),
      ) ?? null;
    if (session?.user_id === PUBLIC_CONTROLLER_ID && this.config.ACCESS_MODE !== 'public') return null;
    return session;
  }
  require(req: FastifyRequest, role?: string) {
    const s = this.session(req.cookies.skp_session);
    if (!s) throw new AppError('UNAUTHORIZED', 401);
    if (role && s.role !== role) throw new AppError('FORBIDDEN', 403);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers['x-csrf-token'] !== s.csrf)
      throw new AppError('CSRF', 403);
    return s;
  }
  createSession(reply: FastifyReply, userId: string) {
    const raw = token();
    const csrf = token();
    this.store.run(
      'INSERT INTO sessions VALUES(?,?,?,?)',
      hash(raw),
      userId,
      csrf,
      Date.now() + 12 * 3600000,
    );
    reply.setCookie('skp_session', raw, {
      httpOnly: true,
      secure: this.config.secureCookie,
      sameSite: 'strict',
      path: '/',
      maxAge: 43200,
    });
    return csrf;
  }
  async setup(username: string, password: string, reply: FastifyReply) {
    const encoded = await passwordHash(password);
    let id = '';
    this.store.tx(() => {
      if (this.store.get('SELECT id FROM users WHERE id<>? LIMIT 1', PUBLIC_CONTROLLER_ID))
        throw new AppError('ALREADY_CONFIGURED', 409);
      id = randomUUID();
      this.store.run('INSERT INTO users VALUES(?,?,?,?)', id, username, encoded, 'admin');
    });
    return this.createSession(reply, id);
  }
}
