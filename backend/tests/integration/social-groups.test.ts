import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import express from 'express';
import postgres from 'postgres';
import request from 'supertest';
import { createGroupsRouter } from '../../src/modules/social/groups.js';
import { LocalDiskStorage } from '../../src/modules/media/index.js';
import { AppError } from '../../src/shared/errors.js';

const url = process.env.SOCIAL_TEST_DATABASE_URL;
const storage = new LocalDiskStorage('/nonexistent-media', '/media');
describe.skipIf(!url)('groups against disposable PostgreSQL', () => {
  const schema = `social_groups_${randomUUID().replaceAll('-', '')}`;
  const sql = postgres(url ?? 'postgres://unused', { max: 8, connection: { search_path: schema } });
  const users = [randomUUID(), randomUUID(), randomUUID()];
  const events: unknown[] = [];
  let transportDown = false;
  const app = express();
  app.use(express.json());
  app.use(createGroupsRouter(sql, (req, res, next) => {
    const id = req.header('x-user');
    if (!id) return res.status(401).end();
    (req as any).user = { id }; next();
  }, (rooms, event) => { if (transportDown) throw new Error('fan-out unavailable'); events.push({ rooms, event }); }, storage));
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof AppError) return res.status(err.statusCode).json(err.toJSON());
    res.status(500).json({ error: err.message });
  });
  const call = (user: string) => ({ get: (path: string) => request(app).get(path).set('x-user', user), post: (path: string) => request(app).post(path).set('x-user', user), put: (path: string) => request(app).put(path).set('x-user', user), patch: (path: string) => request(app).patch(path).set('x-user', user), delete: (path: string) => request(app).delete(path).set('x-user', user) });
  beforeAll(async () => {
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    await sql`CREATE TABLE users (id uuid PRIMARY KEY, name text NOT NULL)`;
    const setup = postgres(url!, { max: 1, connection: { search_path: schema } });
    try { for (const m of ['0010_social_media', '0011_social_interactions', '0012_post_reactions']) await setup.unsafe(await readFile(new URL(`../../migrations/${m}.sql`, import.meta.url), 'utf8')); }
    finally { await setup.end(); }
    for (const id of users) await sql`INSERT INTO users VALUES (${id}, ${id})`;
  });
  afterAll(async () => { await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await sql.end(); });
  it('covers membership permissions, retries, transfer and deletion', async () => {
    const [a,b,c] = users as [string,string,string];
    expect((await request(app).get('/api/groups')).status).toBe(401);
    expect((await call(a).post('/api/groups').send({ name: '  ' })).status).toBe(400);
    expect((await call(a).post('/api/groups').send({ name: 'x', unknown: true })).status).toBe(400);
    const created = await call(a).post('/api/groups').send({ name: 'Group', description: 'Hello' });
    expect(created.status).toBe(201); expect(created.body).toMatchObject({ name: 'Group', member_count: 1, my_role: 'owner' });
    const id = created.body.id, base = `/api/groups/${id}`;
    expect((await call(b).get(base)).body.my_role).toBeNull();
    expect((await call(b).get('/api/groups?q=rou')).body.total).toBe(1);
    expect((await call(a).get('/api/me/groups')).body.items[0].my_role).toBe('owner');
    expect((await call(b).patch(base).send({ name: 'No' })).status).toBe(403);
    expect((await call(a).patch(base).send({})).status).toBe(400);
    expect((await call(a).patch(base).send({ name: 'New' })).body.name).toBe('New');
    expect((await call(b).put(`${base}/members/me`)).status).toBe(201);
    expect((await call(b).put(`${base}/members/me`)).status).toBe(200);
    expect((await call(c).put(`${base}/members/me`)).status).toBe(201);
    expect((await call(a).get(`${base}/members`)).body.total).toBe(3);
    expect((await call(a).delete(`${base}/members/me`)).status).toBe(409);
    expect((await call(a).patch(`${base}/members/${a}`).send({ role: 'member' })).status).toBe(409);
    expect((await call(a).patch(`${base}/members/${b}`).send({ role: 'admin' })).status).toBe(200);
    expect((await call(b).delete(`${base}/members/${a}`)).status).toBe(403);
    expect((await call(b).delete(`${base}/members/${c}`)).status).toBe(204);
    expect((await call(a).put(`${base}/owner`).send({ user_id: b })).status).toBe(200);
    const count = events.length;
    expect((await call(a).put(`${base}/owner`).send({ user_id: b })).status).toBe(200);
    expect(events).toHaveLength(count);
    expect((await call(a).delete(base)).status).toBe(403);
    expect((await call(b).delete(base)).status).toBe(204);
    expect((await call(a).get(base)).status).toBe(404);
  });
  it('serializes competing transfers and preserves one owner', async () => {
    const [a,b,c] = users as [string,string,string];
    const id = (await call(a).post('/api/groups').send({ name: 'Race' })).body.id;
    const base = `/api/groups/${id}`;
    await Promise.all([call(b).put(`${base}/members/me`), call(c).put(`${base}/members/me`)]);
    const results = await Promise.all([call(a).put(`${base}/owner`).send({ user_id: b }), call(a).put(`${base}/owner`).send({ user_id: c })]);
    expect(results.map(r => r.status).sort()).toEqual([200,403]);
    const owners = await sql`SELECT user_id FROM group_members WHERE group_id = ${id} AND role = 'owner'`;
    expect(owners).toHaveLength(1);
  });
  it('serializes join against removal and never publishes rejected changes', async () => {
    const [a,b,c] = users as [string,string,string];
    const id = (await call(a).post('/api/groups').send({ name: 'Membership race' })).body.id;
    const base = `/api/groups/${id}`;
    const before = events.length;
    const [join, removal] = await Promise.all([call(b).put(`${base}/members/me`), call(a).delete(`${base}/members/${b}`)]);
    expect(join.status).toBe(201);
    // 204: join then removal, both committed. 404: removal ran first and found nobody, so only the join committed.
    expect([204, 404]).toContain(removal.status);
    const removed = removal.status === 204;
    expect(await sql`SELECT role FROM group_members WHERE group_id = ${id} AND user_id = ${b}`).toHaveLength(removed ? 0 : 1);
    expect(events).toHaveLength(before + (removed ? 2 : 1));
    const count = events.length;
    expect((await call(c).patch(base).send({ name: 'Forbidden' })).status).toBe(403);
    expect((await call(c).delete(`${base}/members/me`)).status).toBe(404);
    expect(events).toHaveLength(count);
  });
  it('lets a former owner who created a group be deleted, but not the current owner', async () => {
    const creator = randomUUID(), successor = users[1]!;
    await sql`INSERT INTO users VALUES (${creator}, 'Creator')`;
    const id = (await call(creator).post('/api/groups').send({ name: 'Outlives creator' })).body.id;
    const base = `/api/groups/${id}`;
    await call(successor).put(`${base}/members/me`);
    await expect(sql`DELETE FROM users WHERE id = ${creator}`).rejects.toMatchObject({ code: '23514' });
    expect((await call(creator).put(`${base}/owner`).send({ user_id: successor })).status).toBe(200);
    await sql`DELETE FROM users WHERE id = ${creator}`;
    expect((await call(successor).get(base)).body).toMatchObject({ created_by: null, my_role: 'owner', member_count: 1 });
  });
  it('Express conditionally returns a fresh group representation', async () => {
    const [a,b] = users as [string,string,string];
    const id = (await call(a).post('/api/groups').send({ name: 'Conditional' })).body.id;
    const path = `/api/groups/${id}`;
    const first = await call(a).get(path);
    expect(first.headers.etag).toBeTruthy();
    expect(first.headers['cache-control']).toBe('private, no-cache');
    expect(first.headers.vary).toContain('Authorization');
    const unchanged = await call(a).get(path).set('If-None-Match', first.headers.etag);
    expect(unchanged.status).toBe(304);
    expect(unchanged.text).toBe('');
    expect(Buffer.byteLength(first.text)).toBeGreaterThan(0);
    const denied = await request(app).get(path).set('If-None-Match', first.headers.etag);
    expect(denied.status).toBe(401);
    expect(denied.headers['cache-control']).toBe('private, no-store');
    const other = await call(b).get(path).set('If-None-Match', first.headers.etag);
    expect(other.status).toBe(200); expect(other.body.my_role).toBeNull();
    expect((await call(a).get('/api/groups')).headers['cache-control']).toBe('private, no-store');
    expect((await call(a).get('/api/me/groups')).headers['cache-control']).toBe('private, no-store');
    expect((await call(a).get(`${path}/members`)).headers['cache-control']).toBe('private, no-store');
    transportDown = true;
    try {
      expect((await call(a).patch(path).send({ name: 'Changed' })).status).toBe(200);
      const changed = await call(a).get(path).set('If-None-Match', first.headers.etag);
      expect(changed.status).toBe(200); expect(changed.body.name).toBe('Changed');
      expect((await call(b).put(`${path}/members/me`)).status).toBe(201);
      const counted = await call(a).get(path).set('If-None-Match', changed.headers.etag);
      expect(counted.status).toBe(200); expect(counted.body.member_count).toBe(2);
      expect((await call(a).delete(path)).status).toBe(204);
      const deleted = await call(a).get(path).set('If-None-Match', counted.headers.etag);
      expect(deleted.status).toBe(404);
      expect(deleted.headers['cache-control']).toBe('private, no-store');
    } finally { transportDown = false; }
  });
});
