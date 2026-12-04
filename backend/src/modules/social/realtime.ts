import { createHash, randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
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

export function socialStore(sql: postgres.Sql): Store {
  return {
    async session(hash) {
      const rows = await sql<{ user_id: string }[]>`SELECT user_id FROM auth_sessions WHERE token_hash = ${hash} AND expires_at > NOW()`;
      return rows[0]?.user_id ?? null;
    },
    async visible(target) {
      if (target.kind === 'feed') return true;
      if (target.kind === 'group') return (await sql`SELECT 1 FROM activity_groups WHERE id = ${target.id}`).length > 0;
      return (await sql`SELECT 1 FROM posts WHERE id = ${target.id}`).length > 0;
    },
  };
}

let activePublish: SocialPublish = () => {};
export const publishSocial: SocialPublish = (rooms, event) => activePublish(rooms, event);

export async function createSocialRealtime(http: HttpServer, options: { origins: string[]; store: Store; redisUrl: string | null; redisPrefix?: string; checkIntervalMs?: number }) {
  const io = new Server(http, {
    path: '/api/social/socket.io', transports: ['websocket'], maxHttpBufferSize: 4096,
    connectTimeout: 5000,
    allowRequest: (req, callback) => callback(null, !!req.headers.origin && options.origins.includes(req.headers.origin)),
  });
  let degraded = !!options.redisUrl;
  let closing = false;
  let pub: ReturnType<typeof createClient> | undefined;
  let sub: ReturnType<typeof createClient> | undefined;
  let adapterInstalled = false;
  if (options.redisUrl) {
    pub = createClient({ url: options.redisUrl, socket: { connectTimeout: 3000, reconnectStrategy: retries => Math.min(5000, 100 * 2 ** Math.min(retries, 6)) } });
    sub = pub.duplicate();
    const update = () => {
      const recovered = degraded && adapterInstalled && !!pub?.isReady && !!sub?.isReady;
      degraded = !adapterInstalled || !pub?.isReady || !sub?.isReady;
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
      for (const [socket, names] of rooms) void socket.join(names);
      adapterInstalled = true; update();
    }).catch(() => { degraded = true; });
  }
  const counts = new Map<string, number>();
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token || token.length > 1024) { console.info('Social socket auth failure'); return next(new Error('unauthorized')); }
    const hash = createHash('sha256').update(token).digest('hex');
    delete socket.handshake.auth.token;
    let finished = false;
    const finish = (error?: Error) => { if (!finished) { finished = true; clearTimeout(timer); next(error); } };
    const timer = setTimeout(() => finish(new Error('unauthorized')), 5000);
    options.store.session(hash).then(user => {
      if (!user) { console.info('Social socket auth failure'); return finish(new Error('unauthorized')); }
      socket.data.hash = hash; socket.data.user = user; finish();
    }).catch(() => finish(new Error('unauthorized')));
  });
  io.on('connection', socket => {
    const user = socket.data.user as string;
    const ip = socket.handshake.address;
    const keys = [`u:${user}`, `i:${ip}`];
    if (keys.some(key => (counts.get(key) ?? 0) >= (key.startsWith('u:') ? 8 : 40))) { socket.disconnect(true); return; }
    keys.forEach(key => counts.set(key, (counts.get(key) ?? 0) + 1));
    void socket.join(`user:${user}`);
    console.info('Social socket connected');
    let checks = 0;
    const validate = async () => {
      try { return await Promise.race([options.store.session(socket.data.hash), new Promise<null>(resolve => setTimeout(() => resolve(null), 3000))]) === user; } catch { return false; }
    };
    const interval = setInterval(() => { void validate().then(valid => { if (!valid) socket.disconnect(true); }); }, Math.min(options.checkIntervalMs ?? 30000, 30000));
    let windowStart = Date.now(); let controls = 0;
    const control = async (operation: 'subscribe' | 'unsubscribe', raw: unknown, ack: unknown) => {
      if (typeof ack !== 'function') return;
      if (Date.now() - windowStart >= 10000) { windowStart = Date.now(); controls = 0; }
      if (++controls > 40 || checks >= 8) { ack({ ok: false }); return; }
      checks++;
      try {
        const target = targetOf(raw);
        if (!target || !(await validate())) { ack({ ok: false }); if (target) socket.disconnect(true); return; }
        const room = roomOf(target);
        if (operation === 'subscribe') {
          if (socket.rooms.size >= 52 || !(await options.store.visible(target, user))) { ack({ ok: false }); return; }
          await socket.join(room);
        } else await socket.leave(room);
        ack({ ok: true });
      } catch { ack({ ok: false }); } finally { checks--; }
    };
    socket.on('subscribe', (raw, ack) => { void control('subscribe', raw, ack); });
    socket.on('unsubscribe', (raw, ack) => { void control('unsubscribe', raw, ack); });
    socket.on('disconnect', () => { clearInterval(interval); keys.forEach(key => { const count = (counts.get(key) ?? 1) - 1; if (count) counts.set(key, count); else counts.delete(key); }); });
  });
  const publish: SocialPublish = (rooms, event) => {
    if (!rooms.length) return;
    const { resource, action, id, group_id, post_id, conversation_id } = event;
    const payload = { v: 1, event_id: randomUUID(), resource, action, id, ...(group_id !== undefined && { group_id }), ...(post_id !== undefined && { post_id }), ...(conversation_id !== undefined && { conversation_id }) };
    for (const socket of io.sockets.sockets.values()) {
      const buffer = (socket.conn as unknown as { writeBuffer: unknown[] }).writeBuffer;
      if (buffer.length > 100) socket.disconnect(true);
    }
    (degraded ? io.local : io).to(rooms).emit('social.changed', payload);
  };
  activePublish = publish;
  return {
    publish,
    get degraded() { return degraded; },
    async close() {
      closing = true; if (activePublish === publish) activePublish = () => {};
      // The Redis adapter queues unsubscribe commands while disconnected and
      // does not observe their rejections. Closing the dedicated connections
      // already removes those subscriptions on the Redis side.
      if (degraded && adapterInstalled) io.of('/').adapter.close = () => {};
      await new Promise<void>(resolve => io.close(() => resolve()));
      for (const client of [pub, sub]) if (client?.isOpen) client.disconnect();
    },
  };
}
