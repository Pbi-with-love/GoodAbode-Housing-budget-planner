import { afterEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
// CI's node:alpine image has no redis-server; these tests need a real one.
const hasRedisServer = !spawnSync('redis-server', ['--version']).error;
import { createServer as createNetServer } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { createSocialRealtime } from '../src/modules/social/realtime.js';

const user = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const post = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const clients: Socket[] = [];
const servers: Array<() => Promise<void>> = [];
afterEach(async () => { clients.forEach(c => c.disconnect()); clients.length = 0; await Promise.all(servers.splice(0).map(close => close())); });
async function setup(redisUrl: string | null = null) {
  const http = createServer();
  let valid = true;
  const rt = await createSocialRealtime(http, { origins: ['http://allowed.test'], store: { session: async hash => valid && hash ? user : null, visible: async target => target.kind === 'feed' || target.id === post }, redisUrl });
  await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
  servers.push(async () => { await rt.close(); if (http.listening) await new Promise<void>(resolve => http.close(() => resolve())); });
  const address = http.address(); if (!address || typeof address === 'string') throw Error('address');
  const client = (token = 'token', origin = 'http://allowed.test') => { const c = connect(`http://127.0.0.1:${address.port}`, { path: '/api/social/socket.io', transports: ['websocket'], auth: { token }, extraHeaders: { origin }, reconnection: false }); clients.push(c); return c; };
  return { rt, client, revoke: () => { valid = false; } };
}
const connected = (c: Socket) => new Promise<void>((resolve, reject) => { c.once('connect', () => resolve()); c.once('connect_error', reject); });
const subscribe = (c: Socket, target: unknown) => new Promise<any>(resolve => c.emit('subscribe', target, resolve));
describe('social realtime', () => {
  it('authenticates, validates targets, and broadcasts only identifiers', async () => {
    const { rt, client } = await setup(); const c = client(); await connected(c);
    expect(await subscribe(c, { kind: 'post', id: post })).toEqual({ ok: true });
    expect((await subscribe(c, { kind: 'user', id: user })).ok).toBe(false);
    expect((await subscribe(c, { kind: 'post', id: 'bad' })).ok).toBe(false);
    const event = new Promise<any>(resolve => c.once('social.changed', resolve));
    rt.publish([`post:${post}`, `user:${user}`], { resource: 'post', action: 'updated', id: post });
    expect(await event).toMatchObject({ v: 1, resource: 'post', action: 'updated', id: post, event_id: expect.any(String) });
  });
  it('rejects disallowed origins and revoked sessions', async () => {
    const { client, revoke } = await setup();
    await expect(connected(client('token', 'http://evil.test'))).rejects.toBeDefined();
    const c = client(); await connected(c); revoke();
    expect((await subscribe(c, { kind: 'feed' })).ok).toBe(false);
  });
  it.skipIf(!hasRedisServer)('fans out between two instances and falls back locally during a Redis outage', async () => {
    const probe = createNetServer();
    await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
    const address = probe.address(); if (!address || typeof address === 'string') throw Error('address');
    const port = address.port;
    await new Promise<void>(resolve => probe.close(() => resolve()));
    const startRedis = () => spawn('redis-server', ['--port', String(port), '--save', '', '--appendonly', 'no'], { stdio: 'ignore' });
    let redis = startRedis();
    try {
      const a = await setup(`redis://127.0.0.1:${port}`); const b = await setup(`redis://127.0.0.1:${port}`);
      const deadline = Date.now() + 5000;
      while (a.rt.degraded || b.rt.degraded) { if (Date.now() > deadline) throw Error('Redis did not connect'); await new Promise(resolve => setTimeout(resolve, 50)); }
      await new Promise(resolve => setTimeout(resolve, 200));
      const c = b.client(); await connected(c); await subscribe(c, { kind: 'feed' });
      const event = new Promise<any>(resolve => c.once('social.changed', resolve));
      a.rt.publish(['feed'], { resource: 'post', action: 'created', id: post });
      expect((await event).id).toBe(post);
      const exited = new Promise<void>(resolve => redis.once('exit', () => resolve()));
      redis.kill('SIGTERM'); await exited;
      const outage = Date.now() + 5000;
      while (!b.rt.degraded) { if (Date.now() > outage) throw Error('Redis outage not detected'); await new Promise(resolve => setTimeout(resolve, 50)); }
      const local = new Promise<any>(resolve => c.once('social.changed', resolve));
      b.rt.publish(['feed'], { resource: 'post', action: 'updated', id: post });
      expect((await local).action).toBe('updated');
      const resync = new Promise<void>(resolve => c.once('social.resync', () => resolve()));
      redis = startRedis();
      await Promise.race([resync, new Promise<never>((_, reject) => setTimeout(() => reject(Error('resync timed out')), 5000))]);
    } finally { redis.kill('SIGTERM'); }
  }, 15000);
});
