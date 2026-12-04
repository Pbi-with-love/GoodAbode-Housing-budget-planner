import { createHash, randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { isIP } from 'node:net';
import { Router, type RequestHandler } from 'express';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import type postgres from 'postgres';
import type { SocialPublish } from './events.js';

type Target = { kind: 'feed' } | { kind: 'group' | 'post'; id: string };
type Store = { session(hash: string): Promise<string | null>; visible(target: Target, user: string): Promise<boolean> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const targetOf = (value: unknown): Target | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  if (obj.kind === 'feed' && Object.keys(obj).length === 1) return { kind: 'feed' };
  if ((obj.kind === 'group' || obj.kind === 'post') && Object.keys(obj).length === 2 && typeof obj.id === 'string' && uuid.test(obj.id)) return { kind: obj.kind, id: obj.id };
  return null;
};
const roomOf = (target: Target) => target.kind === 'feed' ? 'feed' : `${target.kind}:${target.id}`;

// A mapped postgres.js query loses cancel(), so carry it over for timeouts.
const cancellable = <R, T>(query: Promise<R> & { cancel(): void }, map: (result: R) => T) => Object.assign(query.then(map), { cancel: () => query.cancel() });

export function socialStore(sql: postgres.Sql): Store {
  return {
    session: hash => cancellable(sql<{ user_id: string }[]>`SELECT user_id FROM auth_sessions WHERE token_hash = ${hash} AND expires_at > NOW()`, rows => rows[0]?.user_id ?? null),
    visible(target) {
      if (target.kind === 'feed') return Promise.resolve(true);
      const query = target.kind === 'group' ? sql`SELECT 1 FROM activity_groups WHERE id = ${target.id}` : sql`SELECT 1 FROM posts WHERE id = ${target.id}`;
      return cancellable(query, rows => rows.length > 0);
    },
  };
}

/** Resolves to the fallback on failure or timeout, cancelling a late query so it frees its pool connection. */
async function bounded<T>(promise: Promise<T> & { cancel?(): unknown }, fallback: T, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<T>(resolve => {
    timer = setTimeout(() => { resolve(fallback); void Promise.resolve(promise.cancel?.()).catch(() => {}); }, timeoutMs);
    timer.unref();
  });
  try { return await Promise.race([promise, timeout]); }
  catch { return fallback; } finally { clearTimeout(timer); }
}

// The Redis adapter drops these promises, so a connection lost mid-command would be an unhandled rejection.
function observe(client: object, names: string[], onFailure: () => void) {
  const methods = client as Record<string, (...args: unknown[]) => Promise<unknown>>;
  for (const name of names) {
    const run = methods[name]!.bind(client);
    methods[name] = (...args) => { const result = run(...args); result.catch(onFailure); return result; };
  }
}

let activePublish: SocialPublish = () => {};
export const publishSocial: SocialPublish = (rooms, event) => activePublish(rooms, event);
let realtimeDegraded = () => true;
export const socialRealtimeStatusRouter = (authenticate: RequestHandler, degraded: () => boolean = () => realtimeDegraded()) => {
  const router = Router();
  router.get('/api/social/realtime/status', authenticate, (_req, res) => { res.json({ fanout: degraded() ? 'degraded' : 'ready' }); });
  return router;
};
const normalizeIp = (ip: string) => ip.startsWith('::ffff:') ? ip.slice(7) : ip;
export function socialClientIp(peer: string, forwarded: string | undefined, trustedProxies: string[]): string {
  const remote = normalizeIp(peer);
  if (trustedProxies.some(ip => normalizeIp(ip) === remote) && forwarded && isIP(forwarded)) return normalizeIp(forwarded);
  return remote;
}

export async function createSocialRealtime(http: HttpServer, options: { origins: string[]; store: Store; redisUrl: string | null; redisPrefix?: string; trustedProxies?: string[]; checkIntervalMs?: number; checkTimeoutMs?: number }) {
  const io = new Server(http, {
    path: '/api/social/socket.io', transports: ['websocket'], maxHttpBufferSize: 4096,
    connectTimeout: 5000,
    allowRequest: (req, callback) => callback(null, !!req.headers.origin && options.origins.includes(req.headers.origin)),
  });
  let degraded = !!options.redisUrl;
  const status = () => degraded;
  realtimeDegraded = status;
  let closing = false;
  let pub: ReturnType<typeof createClient> | undefined;
  let sub: ReturnType<typeof createClient> | undefined;
  let adapterInstalled = false;
  if (options.redisUrl) {
    pub = createClient({ url: options.redisUrl, socket: { connectTimeout: 3000, reconnectStrategy: retries => Math.min(5000, 100 * 2 ** Math.min(retries, 6)) } });
    sub = pub.duplicate();
    let subscribeFailed = false;
    observe(pub, ['publish'], () => {});
    observe(sub, ['subscribe', 'pSubscribe'], () => { subscribeFailed = degraded = true; });
    const update = () => {
      const ready = !subscribeFailed && adapterInstalled && !!pub?.isReady && !!sub?.isReady;
      const recovered = degraded && ready;
      degraded = !ready;
      if (recovered && !closing) { console.info('Social realtime Redis reconnected'); io.local.emit('social.resync'); }
    };
    for (const client of [pub, sub]) {
      client.on('error', () => { if (!degraded) console.error('Social realtime Redis fan-out unavailable'); degraded = true; });
      client.on('ready', update); client.on('end', update); client.on('reconnecting', update);
    }
    const publisher = pub; const subscriber = sub;
    void Promise.all([publisher.connect(), subscriber.connect()]).then(() => {
      if (closing) return;
      const rooms = [...io.sockets.sockets.values()].map(socket => [socket, [...socket.rooms]] as const);
      io.adapter(createAdapter(publisher, subscriber, { key: options.redisPrefix ?? 'social' }));
      for (const [socket, names] of rooms) void socket.join([...names]);
      adapterInstalled = true; update();
    }).catch(() => { degraded = true; });
  }
  const counts = new Map<string, number>();
  const timeoutMs = Math.max(1, Math.min(options.checkTimeoutMs ?? 3000, 3000));
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token || token.length > 1024) { console.info('Social socket auth failure'); return next(new Error('unauthorized')); }
    const hash = createHash('sha256').update(token).digest('hex');
    delete socket.handshake.auth.token;
    void bounded(options.store.session(hash), null, timeoutMs).then(user => {
      if (!user) { console.info('Social socket auth failure'); return next(new Error('unauthorized')); }
      socket.data.hash = hash; socket.data.user = user; next();
    });
  });
  io.on('connection', socket => {
    const user = socket.data.user as string;
    const forwarded = socket.handshake.headers['x-forwarded-for'];
    const ip = socialClientIp(socket.handshake.address, typeof forwarded === 'string' ? forwarded : undefined, options.trustedProxies ?? []);
    const keys = [`u:${user}`, `i:${ip}`];
    if (keys.some(key => (counts.get(key) ?? 0) >= (key.startsWith('u:') ? 8 : 40))) { socket.disconnect(true); return; }
    keys.forEach(key => counts.set(key, (counts.get(key) ?? 0) + 1));
    void socket.join(`user:${user}`);
    console.info('Social socket connected');
    let checks = 0;
    const validate = async () => await bounded(options.store.session(socket.data.hash), null, timeoutMs) === user;
    // Interval plus timeout stays under 30 s, with a second to spare for timer drift.
    const interval = setInterval(() => { void validate().then(valid => { if (!valid) socket.disconnect(true); }); }, Math.max(1, Math.min(options.checkIntervalMs ?? 25000, 29000 - timeoutMs)));
    interval.unref();
    let windowStart = Date.now(); let controls = 0;
    let queue = Promise.resolve();
    const subscriptions = new Set<string>();
    const control = async (operation: 'subscribe' | 'unsubscribe', raw: unknown, ack: unknown) => {
      if (typeof ack !== 'function') return;
      if (Date.now() - windowStart >= 10000) { windowStart = Date.now(); controls = 0; }
      if (++controls > 40 || checks >= 8) { ack({ ok: false }); return; }
      checks++;
      const work = async () => { try {
        if (!socket.connected) return;
        const target = targetOf(raw);
        if (!target || !(await validate())) { ack({ ok: false }); if (target) socket.disconnect(true); return; }
        const room = roomOf(target);
        if (operation === 'subscribe') {
          if ((!subscriptions.has(room) && subscriptions.size >= 50) || !(await bounded(options.store.visible(target, user), false, timeoutMs))) { ack({ ok: false }); return; }
          await socket.join(room); subscriptions.add(room);
        } else { await socket.leave(room); subscriptions.delete(room); }
        ack({ ok: true });
      } catch { ack({ ok: false }); } finally { checks--; } };
      queue = queue.then(work, work);
      await queue;
    };
    socket.on('subscribe', (raw, ack) => { void control('subscribe', raw, ack); });
    socket.on('unsubscribe', (raw, ack) => { void control('unsubscribe', raw, ack); });
    // Packets queued since the last flush, including those fanned in from other instances.
    let queued = 0;
    socket.conn.on('packetCreate', () => { if (++queued === 101) process.nextTick(() => socket.conn.close(true)); });
    socket.conn.on('drain', () => { queued = 0; });
    socket.on('disconnect', () => { clearInterval(interval); keys.forEach(key => { const count = (counts.get(key) ?? 1) - 1; if (count) counts.set(key, count); else counts.delete(key); }); });
  });
  const publish: SocialPublish = (rooms, event) => {
    if (!rooms.length) return;
    const { resource, action, id, group_id, post_id, conversation_id } = event;
    const payload = { v: 1, event_id: randomUUID(), resource, action, id, ...(group_id !== undefined && { group_id }), ...(post_id !== undefined && { post_id }), ...(conversation_id !== undefined && { conversation_id }) };
    (degraded ? io.local : io).to(rooms).emit('social.changed', payload);
  };
  activePublish = publish;
  return {
    publish,
    get degraded() { return degraded; },
    async close() {
      closing = true; if (activePublish === publish) activePublish = () => {};
      if (realtimeDegraded === status) realtimeDegraded = () => true;
      // The Redis adapter queues unsubscribe commands while disconnected and
      // does not observe their rejections. Closing the dedicated connections
      // already removes those subscriptions on the Redis side.
      if (adapterInstalled) io.of('/').adapter.close = () => {};
      const closed = new Promise<void>(resolve => io.close(() => resolve()));
      // In-flight requests get 3 s; after that they would hold close() past the shutdown deadline.
      const force = setTimeout(() => http.closeAllConnections(), 3000);
      await closed;
      clearTimeout(force);
      for (const client of [pub, sub]) if (client?.isOpen) client.disconnect();
    },
  };
}
