import { afterEach, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createServer, request as httpRequest } from 'node:http';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
// CI's node:alpine image has no redis-server; these tests need a real one.
const hasRedisServer = !spawnSync('redis-server', ['--version']).error;
import { createServer as createNetServer } from 'node:net';
import { createClient } from 'redis';
import { io as connect, type Socket } from 'socket.io-client';
import { createSocialRealtime, socialClientIp, socialRealtimeStatusRouter, socialStore } from '../src/modules/social/realtime.js';

const sockets: Socket[] = [];
let close: (() => Promise<void>) | undefined;
afterEach(async () => { vi.restoreAllMocks(); sockets.splice(0).forEach(s => s.disconnect()); await close?.(); close = undefined; });
type Options = Parameters<typeof createSocialRealtime>[1];
async function start(options: Partial<Options> = {}) {
  const http = createServer();
  const rt = await createSocialRealtime(http, { origins: ['http://allowed.test'], redisUrl: null, store: { session: async hash => hash, visible: async () => true }, ...options });
  close = () => rt.close();
  await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
  const address = http.address(); if (!address || typeof address === 'string') throw Error('address');
  const client = (token = 'token', forwarded?: string) => { const c = connect(`http://127.0.0.1:${address.port}`, { path: '/api/social/socket.io', transports: ['websocket'], auth: { token }, extraHeaders: { origin: 'http://allowed.test', ...(forwarded && { 'x-forwarded-for': forwarded }) }, reconnection: false }); sockets.push(c); return c; };
  return { http, rt, client, port: address.port };
}
const connected = (c: Socket) => new Promise<void>((resolve, reject) => { c.once('connect', resolve); c.once('connect_error', reject); });
const send = (c: Socket, event: string, target: unknown) => new Promise<{ ok: boolean }>(resolve => c.emit(event, target, resolve));
const post = (index: number) => ({ kind: 'post', id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}` });
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
/** Connects, then reports whether the server kept the socket. */
const kept = async (c: Socket) => { await connected(c); await sleep(50); return c.connected; };
it('trusts a forwarded client address only from an explicitly trusted peer', () => {
  expect(socialClientIp('::ffff:172.30.225.2', '198.51.100.1', ['172.30.225.2'])).toBe('198.51.100.1');
  expect(socialClientIp('198.51.100.2', '198.51.100.1', ['172.30.225.2'])).toBe('198.51.100.2');
  expect(socialClientIp('172.30.225.2', '198.51.100.1, 198.51.100.9', ['172.30.225.2'])).toBe('172.30.225.2');
});
it('protects the status endpoint with the supplied authentication middleware', async () => {
  const app = express();
  app.use(socialRealtimeStatusRouter((req, res, next) => req.headers.authorization === 'Bearer ok' ? next() : res.sendStatus(401), () => true));
  expect((await request(app).get('/api/social/realtime/status')).status).toBe(401);
  expect((await request(app).get('/api/social/realtime/status').set('Authorization', 'Bearer ok')).body).toEqual({ fanout: 'degraded' });
});
it('disconnects when a session check hangs and serializes concurrent subscriptions', async () => {
  let valid = true;
  const http = createServer();
  const rt = await createSocialRealtime(http, { origins: ['http://allowed.test'], redisUrl: null, checkIntervalMs: 100, checkTimeoutMs: 40,
    store: { session: async () => valid ? 'user' : new Promise<string>(() => {}), visible: async () => { await new Promise(resolve => setTimeout(resolve, 10)); return true; } } });
  close = () => rt.close();
  await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
  const address = http.address(); if (!address || typeof address === 'string') throw Error('address');
  const c = connect(`http://127.0.0.1:${address.port}`, { path: '/api/social/socket.io', transports: ['websocket'], auth: { token: 'token' }, extraHeaders: { origin: 'http://allowed.test' }, reconnection: false }); sockets.push(c);
  await new Promise<void>((resolve, reject) => { c.once('connect', resolve); c.once('connect_error', reject); });
  const replies = await Promise.all(Array.from({ length: 10 }, (_, index) => new Promise<{ok:boolean}>(resolve => c.emit('subscribe', { kind: 'post', id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}` }, resolve))));
  expect(replies.filter(result => !result.ok).length).toBeGreaterThanOrEqual(2);
  valid = false;
  const start = Date.now();
  await new Promise<void>(resolve => c.once('disconnect', () => resolve()));
  expect(Date.now() - start).toBeLessThan(250);
});
it('caps one socket at 50 subscriptions, and unsubscribing frees a slot', async () => {
  let now = Date.now(); vi.spyOn(Date, 'now').mockImplementation(() => now);
  const { client } = await start(); const c = client(); await connected(c);
  for (let i = 0; i < 50; i++) { if (i % 40 === 0) now += 10000; expect((await send(c, 'subscribe', post(i))).ok).toBe(true); }
  expect((await send(c, 'subscribe', post(50))).ok).toBe(false);
  expect((await send(c, 'subscribe', post(0))).ok).toBe(true);
  expect((await send(c, 'unsubscribe', post(0))).ok).toBe(true);
  expect((await send(c, 'subscribe', post(50))).ok).toBe(true);
});
it('applies the 40-connection cap per forwarded client only behind a trusted proxy', async () => {
  const trusted = await start({ trustedProxies: ['127.0.0.1'] });
  for (let i = 0; i < 40; i++) await connected(trusted.client(`user${i}`, '198.51.100.1'));
  expect(await kept(trusted.client('extra', '198.51.100.1'))).toBe(false);
  expect(await kept(trusted.client('other', '198.51.100.2'))).toBe(true);
  sockets.splice(0).forEach(s => s.disconnect()); await close?.();
  const untrusted = await start();
  for (let i = 0; i < 40; i++) await connected(untrusted.client(`user${i}`, `198.51.100.${i}`));
  expect(await kept(untrusted.client('extra', '198.51.100.200'))).toBe(false);
});
it('cancels session queries that outlive their timeout, at handshake and revalidation', async () => {
  let hang = false; let cancelled = 0;
  const sql = (() => {
    const query: Promise<unknown> = hang ? new Promise(() => {}) : Promise.resolve([{ user_id: 'user' }]);
    return Object.assign(query, { cancel: () => { cancelled++; } });
  }) as unknown as Parameters<typeof socialStore>[0];
  const { client } = await start({ store: socialStore(sql), checkIntervalMs: 60, checkTimeoutMs: 30 });
  const c = client(); await connected(c);
  expect(cancelled).toBe(0);
  hang = true;
  await new Promise<void>(resolve => c.once('disconnect', () => resolve()));
  expect(cancelled).toBe(1);
  await expect(connected(client())).rejects.toBeDefined();
  expect(cancelled).toBe(2);
});
it('drops only the recipient whose outgoing backlog exceeds 100 packets', async () => {
  const { rt, client } = await start();
  const slow = client('slow'); const bystander = client('bystander'); await Promise.all([connected(slow), connected(bystander)]);
  const dropped = new Promise<void>(resolve => slow.once('disconnect', () => resolve()));
  const room = `user:${createHash('sha256').update('slow').digest('hex')}`;
  for (let i = 0; i < 150; i++) rt.publish([room], { resource: 'post', action: 'updated', id: 'x' });
  await dropped; await sleep(50);
  expect(bystander.connected).toBe(true);
});
it('closes even while an HTTP request is still open', async () => {
  const { http, port } = await start();
  const received = new Promise<void>(resolve => http.on('request', () => resolve()));
  const pending = httpRequest({ host: '127.0.0.1', port, path: '/hang' }).on('error', () => {}); pending.end();
  await received;
  const done = close!(); close = undefined;
  const result = await Promise.race([done.then(() => 'closed'), sleep(6000).then(() => 'stuck')]);
  pending.destroy(); await done;
  expect(result).toBe('closed');
}, 10000);
it.skipIf(!hasRedisServer)('survives Redis dying while a fan-out publish is in flight', async () => {
  const probe = createNetServer();
  await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
  const address = probe.address(); if (!address || typeof address === 'string') throw Error('address');
  await new Promise<void>(resolve => probe.close(() => resolve()));
  const redis = spawn('redis-server', ['--port', String(address.port), '--save', '', '--appendonly', 'no'], { stdio: 'ignore' });
  const unhandled: unknown[] = []; const record = (reason: unknown) => { unhandled.push(reason); };
  process.on('unhandledRejection', record);
  try {
    const url = `redis://127.0.0.1:${address.port}`;
    const { rt } = await start({ redisUrl: url });
    const deadline = Date.now() + 5000;
    while (rt.degraded) { if (Date.now() > deadline) throw Error('Redis did not connect'); await sleep(25); }
    const admin = createClient({ url, socket: { reconnectStrategy: false } }); admin.on('error', () => {});
    await admin.connect(); await admin.sendCommand(['CLIENT', 'PAUSE', '10000', 'ALL']);
    rt.publish(['feed'], { resource: 'post', action: 'created', id: 'x' });
    await sleep(50); redis.kill('SIGKILL'); await sleep(300);
    expect(unhandled).toEqual([]);
  } finally { process.off('unhandledRejection', record); redis.kill('SIGKILL'); }
}, 15000);
