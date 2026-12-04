import { createHash, randomUUID } from 'node:crypto';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { request } from 'node:http';
import postgres from 'postgres';
import { io, type Socket } from 'socket.io-client';

// Explicit opt-in: this suite starts and destroys its own PostgreSQL and Redis.
// Nginx: set SOCIAL_RELEASE_NGINX_BIN (local binary) or SOCIAL_RELEASE_NGINX_IMAGE (Docker Desktop). See docs/ideas/social-release-checks.md.
const enabled = process.env.SOCIAL_RELEASE_TEST === '1';
const origin = 'http://social-release.test';
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function port() { const s = createServer(); await new Promise<void>(r => s.listen(0, '127.0.0.1', r)); const a = s.address(); if (!a || typeof a === 'string') throw Error('port'); await new Promise<void>(r => s.close(() => r())); return a.port; }
async function until(fn: () => Promise<boolean>, label: string) { const end = Date.now() + 15000; while (Date.now() < end) { try { if (await fn()) return; } catch {} await delay(100); } throw Error(`Timed out waiting for ${label}`); }
function connect(url: string, token: string) { return io(url, { path: '/api/social/socket.io', transports: ['websocket'], auth: { token }, extraHeaders: { origin }, reconnection: false }); }
function connected(c: Socket) { return new Promise<void>((resolve, reject) => { c.once('connect', resolve); c.once('connect_error', reject); }); }
function subscribe(c: Socket, target: object) { return new Promise<any>(resolve => c.timeout(5000).emit('subscribe', target, (err: Error | null, result: unknown) => resolve(err || result))); }
function upgradeStatus(url: string) { return new Promise<number>((resolve, reject) => { const r = request(`${url}/api/social/socket.io/?EIO=4&transport=websocket`, { headers: { origin, connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' } }); r.on('upgrade', (res, s) => { s.destroy(); resolve(res.statusCode!); }); r.on('response', res => { res.resume(); resolve(res.statusCode!); }); r.on('error', reject); r.setTimeout(5000, () => r.destroy(Error('upgrade timeout'))); r.end(); }); }
function event(c: Socket, filter: (v: any) => boolean) { return new Promise<any>((resolve, reject) => { const timer = setTimeout(() => { c.off('social.changed', handler); reject(Error('event timeout')); }, 5000); const handler = (v: any) => { if (filter(v)) { clearTimeout(timer); c.off('social.changed', handler); resolve(v); } }; c.on('social.changed', handler); }); }

describe.skipIf(!enabled)('social release on isolated services', () => {
  let dir: string, dbPort: number, redisPort: number, aPort: number, bPort: number, nginxPort: number;
  let db: postgres.Sql; const children: ChildProcess[] = []; const sockets: Socket[] = [];
  const users = [randomUUID(), randomUUID(), randomUUID()]; const tokens = users.map(() => randomUUID());
  const pgBin = process.env.SOCIAL_RELEASE_PG_BIN || '/opt/homebrew/opt/postgresql@17/bin';
  const nginxBin = process.env.SOCIAL_RELEASE_NGINX_BIN;
  const nginxImage = process.env.SOCIAL_RELEASE_NGINX_IMAGE;
  const container = `social-release-${randomUUID()}`;
  const url = (p: number) => `http://127.0.0.1:${p}`;
  const backend = resolve(process.cwd());
  function start(command: string, args: string[], env?: NodeJS.ProcessEnv) { const child = spawn(command, args, { cwd: backend, env: env || process.env, stdio: 'ignore' }); children.push(child); return child; }
  async function api(base: string, token: string, path: string, method = 'GET', body?: object) {
    const response = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = response.status === 204 ? null : await response.json(); return { status: response.status, data };
  }
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'social-release-')); [dbPort, redisPort, aPort, bPort, nginxPort] = await Promise.all([port(), port(), port(), port(), port()]);
    execFileSync(join(pgBin, 'initdb'), ['-D', join(dir, 'pg'), '-A', 'trust', '--no-locale'], { stdio: 'ignore' });
    start(join(pgBin, 'postgres'), ['-D', join(dir, 'pg'), '-p', String(dbPort), '-h', '127.0.0.1', '-k', ''], { PATH: process.env.PATH, LC_ALL: 'C' });
    start('redis-server', ['--bind', '127.0.0.1', '--port', String(redisPort), '--save', '', '--appendonly', 'no']);
    db = postgres(`postgres://127.0.0.1:${dbPort}/postgres`, { max: 1 });
    await until(async () => { await db`SELECT 1`; return true; }, 'PostgreSQL');
    await db`CREATE TABLE users (id uuid PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL, role text NOT NULL DEFAULT 'user', phone text, avatar_key text, created_at timestamptz NOT NULL DEFAULT now())`;
    await db`CREATE TABLE auth_sessions (id uuid PRIMARY KEY, user_id uuid REFERENCES users(id), token_hash text NOT NULL, expires_at timestamptz NOT NULL)`;
    await db`CREATE TABLE housing_options (id uuid PRIMARY KEY, name text)`;
    for (const migration of ['0008_private_messages.sql', '0009_message_inbox_visibility.sql', '0010_social_media.sql', '0011_social_interactions.sql', '0012_post_reactions.sql']) await db.unsafe(await readFile(join(backend, 'migrations', migration), 'utf8'));
    for (let i = 0; i < users.length; i++) { await db`INSERT INTO users (id, name, email) VALUES (${users[i]!}, ${`User ${i}`}, ${`${i}@test.invalid`})`; await db`INSERT INTO auth_sessions VALUES (${randomUUID()}, ${users[i]!}, ${createHash('sha256').update(tokens[i]!).digest('hex')}, now() + interval '1 day')`; }
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmpdir(), DOTENV_CONFIG_PATH: join(dir, 'no.env'), MEDIA_ROOT: join(dir, 'media'), DATABASE_URL: `postgres://127.0.0.1:${dbPort}/postgres`, REDIS_URL: `redis://127.0.0.1:${redisPort}`, SOCIAL_SOCKET_ORIGINS: origin, SOCIAL_REDIS_PREFIX: `release-${randomUUID()}`, HOST: '127.0.0.1' };
    for (const p of [aPort, bPort]) start(join(backend, 'node_modules/.bin/tsx'), ['src/server.ts'], { ...env, PORT: String(p) });
    for (const p of [aPort, bPort]) await until(async () => (await fetch(`http://127.0.0.1:${p}/api/health`)).ok, `backend ${p}`);
    for (const p of [aPort, bPort]) await until(async () => (await api(url(p), tokens[0]!, '/api/social/realtime/status')).data.fanout === 'ready', `fan-out ${p}`);
    if (nginxBin || nginxImage) {
      // The shipped config, with only the listen address and upstream rewritten.
      const shipped = await readFile(resolve(backend, '../frontend/nginx.conf'), 'utf8');
      const server = shipped.replace('listen 80;', nginxBin ? `listen 127.0.0.1:${nginxPort};` : 'listen 80;').replaceAll('http://backend:3000', `http://${nginxBin ? '127.0.0.1' : 'host.docker.internal'}:${bPort}`);
      if (nginxBin) {
        await writeFile(join(dir, 'nginx.conf'), `pid ${dir}/nginx.pid;\nerror_log ${dir}/nginx-error.log;\nevents {}\nhttp { ${server} }\n`);
        start(nginxBin, ['-p', `${dir}/`, '-c', join(dir, 'nginx.conf'), '-g', 'daemon off;']);
      } else {
        await writeFile(join(dir, 'default.conf'), server);
        start('docker', ['run', '--rm', '--name', container, '-p', `127.0.0.1:${nginxPort}:80`, '-v', `${join(dir, 'default.conf')}:/etc/nginx/conf.d/default.conf:ro`, nginxImage!]);
      }
      await until(async () => (await fetch(`${url(nginxPort)}/api/health`)).ok, 'nginx');
    }
  }, 45000);
  afterAll(async () => {
    sockets.forEach(s => s.disconnect());
    if (!nginxBin && nginxImage) try { execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' }); } catch {}
    children.reverse().forEach(p => p.kill('SIGTERM'));
    await Promise.all(children.map(p => p.exitCode !== null || p.signalCode !== null ? Promise.resolve() : new Promise<void>(r => { p.once('exit', () => r()); setTimeout(() => { p.kill('SIGKILL'); r(); }, 3000).unref(); })));
    if (db) await db.end({ timeout: 1 }); if (dir) await rm(dir, { recursive: true, force: true });
  }, 15000);
  // Time from sending the comment POST to process A until the socket on process B receives its event.
  async function latency(reader: Socket, label: string) {
    const created = await api(url(aPort), tokens[0]!, '/api/posts', 'POST', { body: label }); expect(created.status).toBe(201);
    expect(await subscribe(reader, { kind: 'post', id: created.data.id })).toEqual({ ok: true });
    const samples: number[] = [];
    for (let i = 0; i < 20; i++) {
      const received = event(reader, v => v.resource === 'comment' && v.action === 'created' && v.post_id === created.data.id); const started = performance.now();
      const [changed, comment] = await Promise.all([received.then(v => { samples.push(performance.now() - started); return v; }), api(url(aPort), tokens[0]!, `/api/posts/${created.data.id}/comments`, 'POST', { body: `Sample ${i}` })]);
      expect(comment.status).toBe(201); expect(changed.id).toBe(comment.data.id);
    }
    samples.sort((x, y) => x - y);
    console.info(`${label}: HTTP-to-socket comment latency over ${samples.length} samples: min ${samples[0]!.toFixed(1)} ms, median ${((samples[9]! + samples[10]!) / 2).toFixed(1)} ms, max ${samples[19]!.toFixed(1)} ms`);
  }
  it('delivers committed HTTP changes across processes and resyncs through REST after a disconnect', async () => {
    const a = url(aPort), b = url(bPort);
    const reader = connect(b, tokens[1]!); sockets.push(reader); await connected(reader);
    const created = await api(a, tokens[0]!, '/api/posts', 'POST', { body: 'Original' }); expect(created.status).toBe(201); const id = created.data.id;
    expect(await subscribe(reader, { kind: 'post', id })).toEqual({ ok: true });
    const received = event(reader, v => v.resource === 'comment' && v.action === 'created');
    const comment = await api(a, tokens[0]!, `/api/posts/${id}/comments`, 'POST', { body: 'Comment' }); expect(comment.status).toBe(201);
    expect(await received).toMatchObject({ v: 1, resource: 'comment', action: 'created', id: comment.data.id, post_id: id, event_id: expect.any(String) });
    expect((await api(b, tokens[1]!, `/api/posts/${id}`)).data.comment_count).toBe(1);
    expect((await api(b, tokens[1]!, `/api/posts/${id}/comments`)).data.items[0].body).toBe('Comment');
    reader.disconnect();
    expect((await api(a, tokens[0]!, `/api/posts/${id}`, 'PATCH', { body: 'Edited while offline' })).status).toBe(200);
    expect((await api(a, tokens[0]!, `/api/comments/${comment.data.id}`, 'DELETE')).status).toBe(204);
    reader.connect(); await connected(reader); expect(await subscribe(reader, { kind: 'post', id })).toEqual({ ok: true });
    expect((await api(b, tokens[1]!, `/api/posts/${id}`)).data).toMatchObject({ body: 'Edited while offline', comment_count: 0 });
    expect((await api(b, tokens[1]!, `/api/posts/${id}/comments`)).data.items).toEqual([]);
    const afterResync = event(reader, v => v.resource === 'post' && v.action === 'deleted' && v.id === id);
    expect((await api(a, tokens[0]!, `/api/posts/${id}`, 'DELETE')).status).toBe(204); await afterResync;
    expect((await api(b, tokens[1]!, `/api/posts/${id}`)).status).toBe(404);
    await latency(reader, 'Direct to process B');
  }, 60000);
  it('keeps a private conversation away from an authenticated outsider on either process', async () => {
    const a = url(aPort), b = url(bPort);
    const reader = connect(b, tokens[1]!), outsiders = [connect(a, tokens[2]!), connect(b, tokens[2]!)]; sockets.push(reader, ...outsiders);
    await Promise.all([reader, ...outsiders].map(connected));
    const post = await api(a, tokens[0]!, '/api/posts', 'POST', { body: 'Public' }); expect(post.status).toBe(201);
    const seen = outsiders.map(socket => { const all: any[] = []; socket.on('social.changed', v => all.push(v)); return all; });
    const conversationEvent = event(reader, v => v.resource === 'conversation' && v.action === 'created');
    const conv = await api(a, tokens[0]!, '/api/messages/conversations', 'POST', { recipient_id: users[1] }); expect(conv.status).toBe(201); await conversationEvent;
    for (const socket of outsiders) {
      expect(await subscribe(socket, { kind: 'conversation', id: conv.data.id })).toEqual({ ok: false });
      expect(await subscribe(socket, { kind: 'user', id: users[1] })).toEqual({ ok: false });
      expect(await subscribe(socket, { kind: 'post', id: post.data.id })).toEqual({ ok: true });
    }
    const messageEvent = event(reader, v => v.resource === 'message' && v.action === 'created');
    const msg = await api(a, tokens[0]!, `/api/messages/conversations/${conv.data.id}/messages`, 'POST', { content: 'Private', client_id: randomUUID() }); expect(msg.status).toBe(201); await messageEvent;
    // A later public event reaching both outsiders proves their sockets were live while the private ones were published.
    const controls = outsiders.map(socket => event(socket, v => v.resource === 'post' && v.action === 'updated' && v.id === post.data.id));
    expect((await api(a, tokens[0]!, `/api/posts/${post.data.id}`, 'PATCH', { body: 'Control' })).status).toBe(200); await Promise.all(controls);
    await delay(300);
    for (const all of seen) expect(all.filter(v => v.resource === 'conversation' || v.resource === 'message')).toEqual([]);
    expect((await api(b, tokens[2]!, '/api/messages/conversations')).data.items).toEqual([]);
    expect((await api(b, tokens[2]!, `/api/messages/conversations/${conv.data.id}`)).status).toBe(404);
    expect((await api(b, tokens[2]!, `/api/messages/conversations/${conv.data.id}/messages`)).status).toBe(404);
    expect((await api(b, tokens[1]!, `/api/messages/conversations/${conv.data.id}/messages`)).data.items[0].content).toBe('Private');
  }, 30000);
  it.skipIf(!nginxBin && !nginxImage)('upgrades to WebSocket through the shipped Nginx config and delivers cross-process events', async () => {
    expect(await upgradeStatus(url(nginxPort))).toBe(101);
    const reader = connect(url(nginxPort), tokens[1]!); sockets.push(reader); await connected(reader);
    expect(reader.io.engine.transport.name).toBe('websocket');
    await latency(reader, 'Through Nginx to process B');
  }, 60000);
});
