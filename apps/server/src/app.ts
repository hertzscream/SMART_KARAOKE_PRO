import Fastify, { LogController, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import staticPlugin from '@fastify/static';
import { Server } from 'socket.io';
import { randomInt, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { Store } from './db.js';
import { Engine } from './engine.js';
import { Auth, AppError, token, hash, verifyPassword, passwordHash, PUBLIC_CONTROLLER_ID } from './auth.js';
import { YouTube } from './youtube.js';
import { configuration, type Config } from './config.js';
import { rotatingLog } from './logging.js';
import { bootstrapAdmin } from './bootstrap.js';
import {
  addSchema,
  commandSchema,
  playerEventSchema,
  videoRef,
} from '../../../packages/shared/src/schema.js';

const credentials = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9_.-]+$/),
  password: z.string().min(12).max(128),
});
const guestIdentity = z.object({ pin: z.string().max(12).default('') });
export async function createApp(config: Config = configuration(), logging = true) {
  const store = new Store(config.DATA_DIR);
  try {
    await bootstrapAdmin(store, config);
  } catch (err) {
    store.close();
    throw err;
  }
  const engine = new Engine(store, config.YOUTUBE_PROVIDER);
  const auth = new Auth(store, config);
  const youtube = new YouTube(config, store);
  const app = Fastify({
    logger: logging
      ? {
          stream: rotatingLog(config.LOG_DIR),
          level: 'info',
          redact: [
            'req.headers.cookie',
            'req.headers.authorization',
            'req.headers.x-csrf-token',
            'password',
            'key',
          ],
          serializers: {
            req: (req: any) => ({ method: req.method, url: req.url?.split('?')[0], id: req.id }),
          },
        }
      : false,
    bodyLimit: 16384,
    trustProxy: config.TRUST_PROXY === 'true' ? 'loopback' : false,
    logController: new LogController({ disableRequestLogging: true }),
  });
  await app.register(cookie);
  await app.register(rateLimit, { max: 240, timeWindow: '1 minute' });
  const setupTokens = new Map<string, number>();
  const guests = new Map<string, number>();
  let pairing: { code: string; until: number } | null = null;
  const local = (ip: string) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip);
  const directLocal = (req: FastifyRequest) =>
    config.localOrigin && local(req.raw.socket.remoteAddress ?? '') && !req.headers['x-forwarded-for'];
  app.addHook('onRequest', async (req, reply) => {
    reply
      .header('X-Content-Type-Options', 'nosniff')
      .header('X-Frame-Options', 'DENY')
      .header('Referrer-Policy', 'strict-origin-when-cross-origin')
      .header('Cache-Control', 'no-store')
      .header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://i.ytimg.com https://*.ytimg.com; frame-src https://www.youtube.com; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    );
    if (config.secureCookie) reply.header('Strict-Transport-Security', 'max-age=31536000');
    if (req.headers.host !== new URL(config.origin).host && req.url !== '/healthz')
      throw new AppError('HOST_NOT_ALLOWED', 403);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin !== config.origin)
      throw new AppError('ORIGIN_REJECTED', 403);
  });
  app.setErrorHandler((err: any, req, reply) => {
    const isZod = err instanceof z.ZodError;
    const status = isZod ? 400 : (err.statusCode ?? 500);
    if (status >= 500) app.log.error({ requestId: req.id, code: err.code ?? 'INTERNAL' }, 'Request failed');
    reply.status(status).send({
      code: isZod
        ? 'VALIDATION_ERROR'
        : err instanceof AppError
          ? err.code
          : status === 429
            ? 'RATE_LIMIT'
            : status < 500
              ? 'BAD_REQUEST'
              : 'INTERNAL_ERROR',
      message: isZod
        ? 'ข้อมูลไม่ถูกต้อง / Invalid input'
        : err instanceof AppError
          ? err.message
          : 'ไม่สามารถดำเนินการได้ / Request failed',
      requestId: req.id,
      retryable: status >= 500 || status === 429,
    });
  });
  app.addHook('onResponse', async (req, reply) => {
    if (logging && !['GET', 'HEAD', 'OPTIONS'].includes(req.method))
      app.log.info(
        {
          eventId: req.id,
          method: req.method,
          route: req.routeOptions.url,
          status: reply.statusCode,
          actorId: auth.session(req.cookies.skp_session)?.user_id ?? 'unauthenticated-or-device',
        },
        'Mutation audited',
      );
  });
  const io = new Server(app.server, {
    maxHttpBufferSize: 16384,
    serveClient: false,
    allowRequest: (req, cb) =>
      cb(null, req.headers.origin === config.origin && req.headers.host === new URL(config.origin).host),
  });
  engine.emit = (snapshot) => {
    io.to('admins').emit('room:snapshot', snapshot);
    engine.player?.socket.emit('room:snapshot', snapshot);
  };
  io.use((socket, next) => {
    const cookies = app.parseCookie(socket.request.headers.cookie ?? '');
    if (socket.handshake.auth.role === 'player') {
      const d =
        cookies.skp_device &&
        store.get('SELECT * FROM devices WHERE token_hash=? AND revoked=0', hash(cookies.skp_device));
      if (!d) return next(new Error('PAIR_REQUIRED'));
      if (engine.online()) return next(new Error('PLAYER_ALREADY_ACTIVE'));
      socket.data.deviceId = d.id;
      socket.data.role = 'player';
    } else {
      const s = auth.session(cookies.skp_session);
      if (!s || socket.handshake.auth.csrf !== s.csrf) return next(new Error('UNAUTHORIZED'));
      socket.data.sessionHash = hash(cookies.skp_session);
      socket.data.role = s.role;
    }
    next();
  });
  io.on('connection', (socket) => {
    if (socket.data.role === 'player') {
      try {
        engine.connect(socket, socket.data.deviceId);
      } catch {
        socket.disconnect(true);
        return;
      }
      let budget = 0;
      let windowStart = Date.now();
      for (const kind of ['state', 'ack', 'ended', 'error', 'heartbeat'])
        socket.on(`player:${kind}`, (raw) => {
          if (Date.now() - windowStart > 1000) {
            budget = 0;
            windowStart = Date.now();
          }
          if (++budget > 120) return;
          if (!store.get('SELECT id FROM devices WHERE id=? AND revoked=0', socket.data.deviceId)) {
            socket.disconnect(true);
            return;
          }
          const parsed = playerEventSchema.safeParse(raw);
          if (parsed.success) engine.event(socket.id, kind, parsed.data);
        });
      socket.on('disconnect', () => engine.disconnect(socket.id));
    } else {
      socket.join('admins');
      socket.emit('room:snapshot', engine.snapshot());
    }
  });
  const clock = setInterval(() => {
    engine.tick();
    for (const [, s] of io.sockets.sockets) {
      if (
        s.data.sessionHash &&
        !store.get(
          'SELECT token_hash FROM sessions WHERE token_hash=? AND expiry>?',
          s.data.sessionHash,
          Date.now(),
        )
      )
        s.disconnect(true);
    }
  }, 1000);
  clock.unref();
  const cleanup = setInterval(() => {
    store.cleanup();
    engine.publish();
    for (const [key, expiry] of guests) if (expiry < Date.now()) guests.delete(key);
    for (const [key, expiry] of setupTokens) if (expiry < Date.now()) setupTokens.delete(key);
  }, 60000);
  cleanup.unref();
  const route = (suffix: string) => `/api/v1${suffix}`;
  const room = (req: any) => {
    if (req.params.id !== 'main') throw new AppError('ROOM_NOT_FOUND', 404);
  };
  const requireGuest = (req: any) => {
    const raw = req.cookies.skp_guest;
    if (!engine.settings().guestEnabled || !raw || (guests.get(hash(raw)) ?? 0) <= Date.now())
      throw new AppError('GUEST_DISABLED_OR_EXPIRED', 403);
    return hash(raw);
  };
  const validateRef = async (ref: string) => {
    const m = await youtube.metadata(ref);
    if (!m.embeddable) throw new AppError('VIDEO_UNAVAILABLE', 409);
    return m;
  };
  app.get('/healthz', async () => ({ ok: true }));
  app.get(route('/auth/me'), async (req, reply) => {
    const s = auth.session(req.cookies.skp_session);
    if (config.ACCESS_MODE === 'public')
      return {
        user: { username: 'Public room', role: 'admin', public: true },
        csrf: s?.csrf ?? auth.createSession(reply, PUBLIC_CONTROLLER_ID),
        setupRequired: false,
        setupAllowed: false,
        provider: config.YOUTUBE_PROVIDER,
        accessMode: 'public',
      };
    const configured = !!store.get('SELECT id FROM users WHERE id<>? LIMIT 1', PUBLIC_CONTROLLER_ID);
    if (!configured && directLocal(req)) {
      const t = token();
      if (setupTokens.size > 100) setupTokens.clear();
      setupTokens.set(hash(t), Date.now() + 600000);
      reply.setCookie('skp_setup', t, {
        httpOnly: true,
        sameSite: 'strict',
        secure: config.secureCookie,
        path: '/',
        maxAge: 600,
      });
    }
    return {
      user: s ? { username: s.username, role: s.role } : null,
      csrf: s?.csrf ?? null,
      setupRequired: !configured,
      setupAllowed: directLocal(req),
      provider: config.YOUTUBE_PROVIDER,
    };
  });
  app.post(
    route('/auth/setup'),
    { config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } },
    async (req, reply) => {
      if (config.ACCESS_MODE === 'public') throw new AppError('PUBLIC_ROOM_NO_LOGIN_REQUIRED', 409);
      const raw = req.cookies.skp_setup;
      if (!directLocal(req) || !raw || (setupTokens.get(hash(raw)) ?? 0) < Date.now())
        throw new AppError('LOCAL_SETUP_REQUIRED', 403);
      const data = credentials.parse(req.body);
      const csrf = await auth.setup(data.username, data.password, reply);
      setupTokens.delete(hash(raw));
      reply.clearCookie('skp_setup', { path: '/' });
      return { csrf };
    },
  );
  app.post(
    route('/auth/login'),
    { config: { rateLimit: { max: 8, timeWindow: '10 minutes' } } },
    async (req, reply) => {
      if (config.ACCESS_MODE === 'public') throw new AppError('PUBLIC_ROOM_NO_LOGIN_REQUIRED', 409);
      const data = credentials.parse(req.body);
      const user = store.get('SELECT * FROM users WHERE username=?', data.username);
      const fallback = 'scrypt:00000000000000000000000000000000:' + '00'.repeat(64);
      const ok = await verifyPassword(data.password, user?.password_hash ?? fallback);
      if (!ok || !user) throw new AppError('INVALID_CREDENTIALS', 401);
      if (req.cookies.skp_session)
        store.run('DELETE FROM sessions WHERE token_hash=?', hash(req.cookies.skp_session));
      return { csrf: auth.createSession(reply, user.id) };
    },
  );
  app.post(route('/auth/logout'), async (req, reply) => {
    auth.require(req);
    store.run('DELETE FROM sessions WHERE token_hash=?', hash(req.cookies.skp_session!));
    reply.clearCookie('skp_session', { path: '/' });
    return { ok: true };
  });
  app.post(route('/auth/change-password'), async (req, reply) => {
    if (config.ACCESS_MODE === 'public') throw new AppError('PUBLIC_ROOM_NO_PASSWORD', 409);
    const s = auth.require(req, 'admin');
    const input = z
      .object({ current: z.string().max(128), password: credentials.shape.password })
      .parse(req.body);
    const user = store.get('SELECT * FROM users WHERE id=?', s.user_id)!;
    if (!(await verifyPassword(input.current, user.password_hash)))
      throw new AppError('INVALID_CREDENTIALS', 401);
    const encoded = await passwordHash(input.password);
    store.tx(() => {
      store.run('UPDATE users SET password_hash=? WHERE id=?', encoded, s.user_id);
      store.run('DELETE FROM sessions WHERE user_id=?', s.user_id);
    });
    return { csrf: auth.createSession(reply, s.user_id) };
  });
  app.get(route('/rooms/:id/snapshot'), async (req) => {
    auth.require(req);
    room(req);
    return engine.snapshot();
  });
  app.post(route('/rooms/:id/pair/start'), async (req) => {
    auth.require(req, 'admin');
    room(req);
    const input = z.object({ takeover: z.boolean().default(false) }).parse(req.body ?? {});
    if (engine.online() && !input.takeover) throw new AppError('TAKEOVER_CONFIRM_REQUIRED', 409);
    pairing = { code: String(randomInt(10000000, 100000000)), until: Date.now() + 120000 };
    return { ...pairing };
  });
  app.post(
    route('/rooms/:id/pair/confirm'),
    { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } },
    async (req, reply) => {
      room(req);
      const { code } = z.object({ code: z.string().regex(/^\d{8}$/) }).parse(req.body);
      if (!pairing || pairing.until < Date.now() || pairing.code !== code)
        throw new AppError('INVALID_PAIR_CODE', 403);
      pairing = null;
      engine.disconnect();
      const raw = token();
      const id = randomUUID();
      store.tx(() => {
        store.run('UPDATE devices SET revoked=1');
        store.run('INSERT INTO devices VALUES(?,?,?,0)', id, hash(raw), 'main');
      });
      reply.setCookie('skp_device', raw, {
        httpOnly: true,
        sameSite: 'strict',
        secure: config.secureCookie,
        path: '/',
        maxAge: 30 * 86400,
      });
      return { ok: true };
    },
  );
  app.get(route('/rooms/:id/player'), async (req) => {
    room(req);
    const d =
      req.cookies.skp_device &&
      store.get('SELECT id FROM devices WHERE token_hash=? AND revoked=0', hash(req.cookies.skp_device));
    if (!d) throw new AppError('PAIR_REQUIRED', 401);
    return { snapshot: engine.snapshot() };
  });
  app.post(
    route('/rooms/:id/player/connect'),
    { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } },
    async (req, reply) => {
      room(req);
      if (!directLocal(req)) auth.require(req, 'admin');
      const { takeover } = z.object({ takeover: z.boolean().default(false) }).parse(req.body ?? {});
      if (engine.online() && !takeover) throw new AppError('PLAYER_ALREADY_ACTIVE', 409);
      const existing =
        req.cookies.skp_device &&
        store.get('SELECT id FROM devices WHERE token_hash=? AND revoked=0', hash(req.cookies.skp_device));
      if (existing && !takeover) return { snapshot: engine.snapshot() };
      if (takeover) engine.disconnect();
      const raw = token();
      store.tx(() => {
        store.run('UPDATE devices SET revoked=1');
        store.run('INSERT INTO devices VALUES(?,?,?,0)', randomUUID(), hash(raw), 'main');
      });
      reply.setCookie('skp_device', raw, {
        httpOnly: true,
        sameSite: 'strict',
        secure: config.secureCookie,
        path: '/',
        maxAge: 30 * 86400,
      });
      return { snapshot: engine.snapshot() };
    },
  );
  app.post(route('/rooms/:id/player/revoke'), async (req) => {
    auth.require(req, 'admin');
    room(req);
    store.run('UPDATE devices SET revoked=1');
    pairing = null;
    engine.disconnect();
    return { ok: true };
  });
  app.get(route('/youtube/status'), async (req) => {
    auth.require(req);
    return {
      provider: config.YOUTUBE_PROVIDER,
      configured: config.YOUTUBE_PROVIDER === 'youtube',
      searchBudget: config.SEARCH_DAILY_BUDGET,
    };
  });
  app.get(
    route('/youtube/search'),
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req) => {
      if (!auth.session(req.cookies.skp_session)) requireGuest(req);
      const input = z
        .object({
          q: z.string().trim().min(1).max(150),
          mode: z.enum(['karaoke', 'general', 'instrumental']).default('karaoke'),
          pageToken: z.string().max(300).default(''),
          refresh: z.enum(['true', 'false']).default('false'),
          suffix: z.enum(['คาราโอเกะ', 'karaoke', 'no vocal']).default('คาราโอเกะ'),
        })
        .parse(req.query);
      return youtube.search(input.q, input.mode, input.pageToken, input.refresh === 'true', input.suffix);
    },
  );
  app.post(route('/youtube/resolve'), async (req) => {
    if (auth.session(req.cookies.skp_session)) auth.require(req);
    else requireGuest(req);
    const { url } = z.object({ url: z.string().max(500) }).parse(req.body);
    return youtube.resolve(url);
  });
  app.post(route('/rooms/:id/queue'), async (req) => {
    auth.require(req);
    room(req);
    const data = addSchema.parse(req.body);
    await validateRef(data.ref);
    const id = engine.add(data.ref, data.singer, data.next, data.allowDuplicate);
    engine.publish();
    return { id };
  });
  app.patch(route('/rooms/:id/queue/reorder'), async (req) => {
    auth.require(req);
    room(req);
    const data = z
      .object({ expectedRevision: z.number().int(), ids: z.array(z.uuid()).max(500) })
      .parse(req.body);
    engine.reorder(data.expectedRevision, data.ids);
    return engine.snapshot();
  });
  app.delete(route('/rooms/:id/queue/:itemId'), async (req) => {
    auth.require(req);
    room(req);
    const data = z.object({ expectedRevision: z.number().int() }).parse(req.body);
    engine.remove((req.params as any).itemId, data.expectedRevision);
    return { ok: true };
  });
  app.post(route('/rooms/:id/queue/clear'), async (req) => {
    auth.require(req);
    room(req);
    const data = z.object({ expectedRevision: z.number().int() }).parse(req.body);
    engine.clear(data.expectedRevision);
    return { ok: true };
  });
  app.post(route('/rooms/:id/commands'), async (req) => {
    auth.require(req);
    room(req);
    const input = commandSchema.parse(req.body);
    if (['PLAY', 'NEXT', 'PLAY_NOW', 'PREVIOUS', 'RESTART'].includes(input.type)) {
      const s = engine.snapshot();
      const refs = s.queue.map((x) => x.ref);
      if (input.type === 'PREVIOUS') {
        const last = store.get('SELECT ref FROM history ORDER BY ended_at DESC LIMIT 1');
        if (last) refs.push(last.ref);
      }
      for (const ref of [...new Set(refs)]) await validateRef(ref);
    }
    return engine.command(input);
  });
  app.get(route('/settings'), async (req) => {
    auth.require(req, 'admin');
    return { ...engine.settings(), baseUrl: config.origin, provider: config.YOUTUBE_PROVIDER };
  });
  app.patch(route('/settings'), async (req) => {
    auth.require(req, 'admin');
    const input = z
      .object({
        locale: z.enum(['th', 'en']).optional(),
        repeat: z.enum(['off', 'one', 'all']).optional(),
        autoNext: z.boolean().optional(),
        guestEnabled: z.boolean().optional(),
        guestPin: z
          .string()
          .regex(/^$|^\d{4,12}$/)
          .optional(),
      })
      .strict()
      .parse(req.body);
    engine.updateSettings(input);
    return { ok: true };
  });
  app.get(route('/favorites'), async (req) => {
    auth.require(req);
    return store
      .all('SELECT * FROM favorites ORDER BY created_at DESC')
      .map((x) => ({ ...x, metadata: store.metadata(x.ref) }));
  });
  app.post(route('/favorites'), async (req) => {
    auth.require(req);
    const { ref } = z.object({ ref: videoRef }).parse(req.body);
    await validateRef(ref);
    store.run('INSERT OR IGNORE INTO favorites VALUES(?,?)', ref, Date.now());
    return { ok: true };
  });
  app.delete(route('/favorites/:ref'), async (req) => {
    auth.require(req);
    store.run('DELETE FROM favorites WHERE ref=?', (req.params as any).ref);
    return { ok: true };
  });
  app.get(route('/history'), async (req) => {
    auth.require(req);
    return store
      .all('SELECT * FROM history ORDER BY ended_at DESC LIMIT 200')
      .map((x) => ({ ...x, metadata: store.metadata(x.ref) }));
  });
  app.delete(route('/history'), async (req) => {
    auth.require(req, 'admin');
    store.run('DELETE FROM history');
    return { ok: true };
  });
  app.get(route('/playlists'), async (req) => {
    auth.require(req);
    return store.all('SELECT * FROM playlists ORDER BY name').map((p) => ({
      ...p,
      items: store
        .all('SELECT * FROM playlist_items WHERE playlist_id=? ORDER BY sort', p.id)
        .map((x) => ({ ...x, metadata: store.metadata(x.ref) })),
    }));
  });
  app.post(route('/playlists'), async (req) => {
    auth.require(req);
    const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(req.body);
    const id = randomUUID();
    store.run('INSERT INTO playlists(id,name) VALUES(?,?)', id, name);
    return { id };
  });
  app.patch(route('/playlists/:playlistId'), async (req) => {
    auth.require(req);
    const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(req.body);
    store.run(
      'UPDATE playlists SET name=?,revision=revision+1 WHERE id=?',
      name,
      (req.params as any).playlistId,
    );
    return { ok: true };
  });
  app.delete(route('/playlists/:playlistId'), async (req) => {
    auth.require(req);
    store.run('DELETE FROM playlists WHERE id=?', (req.params as any).playlistId);
    return { ok: true };
  });
  app.post(route('/playlists/:playlistId/items'), async (req) => {
    auth.require(req);
    const { ref, label } = z
      .object({ ref: videoRef, label: z.string().max(40).default('unknown') })
      .parse(req.body);
    await validateRef(ref);
    const pid = (req.params as any).playlistId;
    if (!store.get('SELECT id FROM playlists WHERE id=?', pid)) throw new AppError('PLAYLIST_NOT_FOUND', 404);
    store.tx(() => {
      const sort = store.get(
        'SELECT COALESCE(MAX(sort),0)+1 AS n FROM playlist_items WHERE playlist_id=?',
        pid,
      )!.n;
      store.run('INSERT INTO playlist_items VALUES(?,?,?,?,?)', randomUUID(), pid, ref, label, sort);
      store.run('UPDATE playlists SET revision=revision+1 WHERE id=?', pid);
    });
    return { ok: true };
  });
  app.delete(route('/playlists/:playlistId/items/:itemId'), async (req) => {
    auth.require(req);
    const p = req.params as any;
    store.tx(() => {
      store.run('DELETE FROM playlist_items WHERE id=? AND playlist_id=?', p.itemId, p.playlistId);
      store.run('UPDATE playlists SET revision=revision+1 WHERE id=?', p.playlistId);
    });
    return { ok: true };
  });
  app.patch(route('/playlists/:playlistId/items/:itemId'), async (req) => {
    auth.require(req);
    const p = req.params as any;
    const { label, expectedRevision } = z
      .object({
        label: z.enum(['karaoke', 'original', 'instrumental', 'unknown']),
        expectedRevision: z.number().int(),
      })
      .parse(req.body);
    store.tx(() => {
      const playlist = store.get('SELECT revision FROM playlists WHERE id=?', p.playlistId);
      if (!playlist || playlist.revision !== expectedRevision) throw new AppError('REVISION_CONFLICT', 409);
      if (
        !store.run(
          'UPDATE playlist_items SET label=? WHERE id=? AND playlist_id=?',
          label,
          p.itemId,
          p.playlistId,
        ).changes
      )
        throw new AppError('ITEM_NOT_FOUND', 404);
      store.run('UPDATE playlists SET revision=revision+1 WHERE id=?', p.playlistId);
    });
    return { ok: true };
  });
  app.post(
    route('/playlists/:playlistId/import-youtube'),
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req) => {
      auth.require(req);
      const pid = (req.params as any).playlistId;
      const input = z
        .object({
          url: z.string().max(500),
          pageToken: z.string().max(300).default(''),
          expectedRevision: z.number().int(),
        })
        .parse(req.body);
      const playlist = store.get('SELECT revision FROM playlists WHERE id=?', pid);
      if (!playlist) throw new AppError('PLAYLIST_NOT_FOUND', 404);
      if (playlist.revision !== input.expectedRevision) throw new AppError('REVISION_CONFLICT', 409);
      const result = await youtube.playlistPage(input.url, input.pageToken);
      let revision = 0;
      store.tx(() => {
        const fresh = store.get('SELECT revision FROM playlists WHERE id=?', pid);
        if (!fresh || fresh.revision !== input.expectedRevision) throw new AppError('REVISION_CONFLICT', 409);
        if (
          store.get('SELECT COUNT(*) AS n FROM playlist_items WHERE playlist_id=?', pid)!.n +
            result.items.length >
          500
        )
          throw new AppError('PLAYLIST_LIMIT', 409);
        const offset = store.get(
          'SELECT COALESCE(MAX(sort),0)+1 AS n FROM playlist_items WHERE playlist_id=?',
          pid,
        )!.n;
        result.items.forEach((m, i) =>
          store.run(
            'INSERT INTO playlist_items VALUES(?,?,?,?,?)',
            randomUUID(),
            pid,
            m.ref,
            'unknown',
            offset + i,
          ),
        );
        store.run('UPDATE playlists SET revision=revision+1 WHERE id=?', pid);
        revision = fresh.revision + 1;
      });
      return {
        count: result.items.length,
        nextPageToken: result.nextPageToken,
        unavailable: result.unavailable,
        revision,
      };
    },
  );
  app.patch(route('/playlists/:playlistId/order'), async (req) => {
    auth.require(req);
    const p = req.params as any;
    const input = z
      .object({ expectedRevision: z.number().int(), ids: z.array(z.uuid()).max(500) })
      .parse(req.body);
    store.tx(() => {
      const playlist = store.get('SELECT * FROM playlists WHERE id=?', p.playlistId);
      if (!playlist || playlist.revision !== input.expectedRevision)
        throw new AppError('REVISION_CONFLICT', 409);
      const ids = store
        .all('SELECT id FROM playlist_items WHERE playlist_id=?', p.playlistId)
        .map((x) => x.id);
      if (
        input.ids.length !== ids.length ||
        new Set(input.ids).size !== ids.length ||
        input.ids.some((x) => !ids.includes(x))
      )
        throw new AppError('INVALID_ORDER');
      input.ids.forEach((id, i) => store.run('UPDATE playlist_items SET sort=? WHERE id=?', i, id));
      store.run('UPDATE playlists SET revision=revision+1 WHERE id=?', p.playlistId);
    });
    return { ok: true };
  });
  app.post(route('/playlists/:playlistId/enqueue'), async (req) => {
    auth.require(req);
    const { allowDuplicate } = z.object({ allowDuplicate: z.boolean().default(false) }).parse(req.body ?? {});
    const items = store.all(
      'SELECT * FROM playlist_items WHERE playlist_id=? ORDER BY sort',
      (req.params as any).playlistId,
    );
    for (const item of items) await validateRef(item.ref);
    const existing = engine.snapshot().queue.map((x) => x.ref);
    if (
      !allowDuplicate &&
      (items.some((x) => existing.includes(x.ref)) || new Set(items.map((x) => x.ref)).size !== items.length)
    )
      throw new AppError('DUPLICATE_CONFIRM_REQUIRED', 409);
    if (engine.snapshot().queue.length + items.length > 500) throw new AppError('QUEUE_LIMIT', 409);
    store.tx(() => {
      for (const item of items) engine.add(item.ref, '', false, true);
    });
    engine.publish();
    return { count: items.length };
  });
  app.get(route('/rooms/:id/guest'), async (req) => {
    room(req);
    return { enabled: engine.settings().guestEnabled };
  });
  app.post(
    route('/rooms/:id/guest'),
    { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } },
    async (req, reply) => {
      room(req);
      const input = guestIdentity.parse(req.body ?? {});
      if (!engine.settings().guestEnabled || input.pin !== engine.settings().guestPin)
        throw new AppError('GUEST_DISABLED_OR_PIN', 403);
      const raw = token();
      if (guests.size > 1000) throw new AppError('GUEST_CAPACITY', 429);
      guests.set(hash(raw), Date.now() + 4 * 3600000);
      reply.setCookie('skp_guest', raw, {
        httpOnly: true,
        sameSite: 'strict',
        secure: config.secureCookie,
        path: '/',
        maxAge: 14400,
      });
      return { ok: true };
    },
  );
  app.post(
    route('/rooms/:id/requests'),
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req) => {
      room(req);
      const guest = requireGuest(req);
      const input = addSchema.parse(req.body);
      await validateRef(input.ref);
      const id = randomUUID();
      store.run(
        'INSERT INTO requests VALUES(?,?,?,?,?,?)',
        id,
        guest,
        input.ref,
        input.singer,
        'PENDING',
        Date.now(),
      );
      io.to('admins').emit('request:updated');
      return { id };
    },
  );
  app.get(route('/rooms/:id/requests'), async (req) => {
    room(req);
    const admin = auth.session(req.cookies.skp_session);
    const rows = admin
      ? store.all('SELECT id,ref,singer,status,created_at FROM requests ORDER BY created_at DESC LIMIT 200')
      : store.all(
          'SELECT id,ref,singer,status,created_at FROM requests WHERE guest_hash=? ORDER BY created_at DESC LIMIT 50',
          requireGuest(req),
        );
    return rows.map((x) => ({ ...x, metadata: store.metadata(x.ref) }));
  });
  app.post(route('/rooms/:id/requests/:requestId/:action'), async (req) => {
    auth.require(req);
    room(req);
    const p = req.params as any;
    if (!['approve', 'reject'].includes(p.action)) throw new AppError('INVALID_ACTION');
    const request = store.get("SELECT * FROM requests WHERE id=? AND status='PENDING'", p.requestId);
    if (!request) throw new AppError('REQUEST_ALREADY_HANDLED', 409);
    if (p.action === 'approve') await validateRef(request.ref);
    const { allowDuplicate } = z.object({ allowDuplicate: z.boolean().default(false) }).parse(req.body ?? {});
    store.tx(() => {
      if (!store.get("SELECT id FROM requests WHERE id=? AND status='PENDING'", p.requestId))
        throw new AppError('REQUEST_ALREADY_HANDLED', 409);
      if (p.action === 'approve') engine.add(request.ref, request.singer, false, allowDuplicate);
      store.run(
        'UPDATE requests SET status=? WHERE id=?',
        p.action === 'approve' ? 'APPROVED' : 'REJECTED',
        p.requestId,
      );
    });
    engine.publish();
    io.to('admins').emit('request:updated');
    return { ok: true };
  });
  app.delete(route('/personal-data'), async (req) => {
    auth.require(req, 'admin');
    store.tx(() => {
      store.run('DELETE FROM history');
      store.run('DELETE FROM requests');
      store.run("UPDATE queue_items SET singer='' ");
    });
    guests.clear();
    engine.publish();
    return { ok: true };
  });
  app.get(route('/readyz'), async (req) => {
    auth.require(req, 'admin');
    return {
      database: store.get('PRAGMA quick_check')?.quick_check === 'ok',
      provider: config.YOUTUBE_PROVIDER,
    };
  });
  const webRoot = path.resolve('dist/web');
  if (existsSync(webRoot)) {
    await app.register(staticPlugin, { root: webRoot, wildcard: false, index: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method !== 'GET' || req.url.startsWith('/api/'))
        return reply
          .status(404)
          .send({ code: 'NOT_FOUND', requestId: req.id, message: 'Not found', retryable: false });
      return reply.sendFile('index.html');
    });
  }
  app.addHook('onClose', async () => {
    clearInterval(clock);
    clearInterval(cleanup);
    engine.persistPosition(true);
    await new Promise<void>((resolve) => io.close(() => resolve()));
    store.close();
  });
  return { app, store, engine, io, youtube, auth };
}
