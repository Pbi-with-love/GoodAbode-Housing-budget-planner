import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import express from 'express';
import postgres from 'postgres';
import request from 'supertest';
import { createGroupsRouter } from '../../src/modules/social/groups.js';
import { createPostsRouter } from '../../src/modules/social/posts.routes.js';
import { LocalDiskStorage } from '../../src/modules/media/index.js';
import { AppError } from '../../src/shared/errors.js';

const url = process.env.SOCIAL_TEST_DATABASE_URL;
const storage = new LocalDiskStorage('/nonexistent-media', '/media');
describe.skipIf(!url)('posts and comments against disposable PostgreSQL', () => {
  const schema = `social_posts_${randomUUID().replaceAll('-', '')}`;
  const sql = postgres(url ?? 'postgres://unused', { max: 5, connection: { search_path: schema, application_name: schema } });
  const owner = randomUUID(), member = randomUUID(), outsider = randomUUID(), admin = randomUUID();
  const events: unknown[] = [];
  let transportDown = false;
  const app = express(); app.use(express.json());
  const authenticate: express.RequestHandler = (req, _res, next) => { (req as any).user = { id: req.header('x-user') || owner }; next(); };
  const publish = (rooms: string[], event: object) => { if (transportDown) throw new Error('fan-out unavailable'); events.push({ rooms, event }); };
  app.use(createPostsRouter(sql, authenticate, publish, storage));
  app.use(createGroupsRouter(sql, authenticate, publish, storage));
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(err instanceof AppError ? err.statusCode : 500).json({ error: err.message }); });
  let group: string;
  beforeAll(async () => {
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    await sql`CREATE TABLE users (id uuid PRIMARY KEY, name text NOT NULL, role text NOT NULL DEFAULT 'user')`;
    const setup = postgres(url!, { max: 1, connection: { search_path: schema } });
    try { for (const m of ['0010_social_media', '0011_social_interactions', '0012_post_reactions']) await setup.unsafe(await readFile(new URL(`../../migrations/${m}.sql`, import.meta.url), 'utf8')); }
    finally { await setup.end(); }
    await sql`INSERT INTO users (id, name, role) VALUES (${owner}, 'Owner', 'user'), (${member}, 'Member', 'user'), (${outsider}, 'Outsider', 'user'), (${admin}, 'Admin', 'admin')`;
    const [row] = await sql`INSERT INTO activity_groups (created_by, name) VALUES (${owner}, 'Group') RETURNING id`; group = row!.id;
    await sql`INSERT INTO group_members (group_id, user_id) VALUES (${group}, ${member})`;
  });
  afterAll(async () => { await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await sql.end(); });
  it('implements post and comment CRUD, reading and moderation', async () => {
    expect((await request(app).post('/api/posts').set('x-user', outsider).send({ body: 'No', group_id: group })).status).toBe(403);
    const created = await request(app).post('/api/posts').set('x-user', member).send({ body: 'Hello', group_id: group });
    expect(created.status).toBe(201); const id = created.body.id;
    expect((await request(app).get(`/api/posts/${id}`).set('x-user', outsider)).body).toMatchObject({ id, body: 'Hello', comment_count: 0, author: { id: member } });
    expect((await request(app).get(`/api/groups/${group}/posts`)).body.items.map((p: any) => p.id)).toContain(id);
    expect((await request(app).get('/api/me/posts').set('x-user', member)).body.items.map((p: any) => p.id)).toContain(id);
    expect((await request(app).post(`/api/posts/${id}/comments`).set('x-user', outsider).send({ body: 'No' })).status).toBe(403);
    const comment = await request(app).post(`/api/posts/${id}/comments`).set('x-user', member).send({ body: 'Comment' });
    expect(comment.status).toBe(201); const cid = comment.body.id;
    expect((await request(app).get(`/api/posts/${id}/comments`)).body.items).toHaveLength(1);
    expect((await request(app).patch(`/api/comments/${cid}`).set('x-user', member).send({ body: 'Changed' })).status).toBe(200);
    expect((await request(app).patch(`/api/posts/${id}`).set('x-user', member).send({ title: 'Title' })).status).toBe(200);
    await sql`DELETE FROM group_members WHERE group_id = ${group} AND user_id = ${member}`;
    expect((await request(app).patch(`/api/posts/${id}`).set('x-user', member).send({ body: 'No' })).status).toBe(403);
    expect((await request(app).delete(`/api/comments/${cid}`).set('x-user', member)).status).toBe(204);
    expect((await request(app).delete(`/api/posts/${id}`).set('x-user', owner)).status).toBe(204);
    expect((await request(app).get(`/api/posts/${id}`)).status).toBe(404);
    // Exact equality also proves payloads carry IDs only: no body, title or author name.
    const rooms = [`group:${group}`, `post:${id}`, `user:${member}`];
    const postEvent = (action: string) => ({ rooms, event: { resource: 'post', action, id, group_id: group } });
    const commentEvent = (action: string) => ({ rooms, event: { resource: 'comment', action, id: cid, post_id: id, group_id: group } });
    expect(events).toEqual([postEvent('created'), commentEvent('created'), commentEvent('updated'), postEvent('updated'), commentEvent('deleted'), postEvent('deleted')]);
  });
  it('marks every post read private and uncacheable, errors included', async () => {
    const id = (await request(app).post('/api/posts').send({ body: 'Cache' })).body.id;
    for (const [path, status] of [['/api/posts', 200], ['/api/me/posts', 200], [`/api/groups/${group}/posts`, 200],
      [`/api/posts/${id}`, 200], [`/api/posts/${id}/comments`, 200], [`/api/posts/${randomUUID()}`, 404],
      [`/api/posts/${randomUUID()}/comments`, 404], [`/api/groups/${randomUUID()}/posts`, 404], ['/api/posts?limit=0', 400]] as const) {
      const response = await request(app).get(path);
      expect([path, response.status, response.headers['cache-control']]).toEqual([path, status, 'private, no-store']);
    }
    const denied = express();
    denied.use(createPostsRouter(sql, (_req, _res, next) => next(AppError.unauthorized('No')), publish, storage));
    denied.use((err: AppError, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(err.statusCode).end(); });
    for (const path of ['/api/posts', '/api/me/posts', `/api/groups/${group}/posts`, `/api/posts/${id}`, `/api/posts/${id}/comments`])
      expect((await request(denied).get(path)).headers['cache-control']).toBe('private, no-store');
    await sql`DELETE FROM posts WHERE id = ${id}`;
  });
  it('validates writes and paginates equal timestamps without loss', async () => {
    expect((await request(app).post('/api/posts').send({ body: ' ', extra: true })).status).toBe(400);
    expect((await request(app).get('/api/posts?limit=0')).status).toBe(400);
    expect((await request(app).get('/api/posts?before=bad')).status).toBe(400);
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    for (const id of ids) await sql`INSERT INTO posts (id, author_id, body, created_at) VALUES (${id}, ${owner}, 'Tie', '2025-01-01 00:00:00.123456+00')`;
    const first = await request(app).get('/api/posts?limit=2');
    const second = await request(app).get('/api/posts').query({ limit: 2, before: first.body.next_cursor });
        expect([...first.body.items, ...second.body.items].map((p: any) => p.id)).toEqual(ids.sort().reverse());
    expect(second.body.next_cursor).toBeNull();
    expect((await request(app).delete(`/api/posts/${ids[0]}`).set('x-user', admin)).status).toBe(204);
  });
  it('enforces moderator and author permissions and pages comments forward', async () => {
    const p = await request(app).post('/api/posts').send({ body: 'General' });
    const id = p.body.id;
    const rooms = ['feed', `post:${id}`, `user:${owner}`];
    expect(events.at(-1)).toEqual({ rooms, event: { resource: 'post', action: 'created', id, group_id: null } });
    const reply = await request(app).post(`/api/posts/${id}/comments`).set('x-user', outsider).send({ body: 'Reply' });
    expect(events.at(-1)).toEqual({ rooms, event: { resource: 'comment', action: 'created', id: reply.body.id, post_id: id, group_id: null } });
    expect((await request(app).delete(`/api/comments/${reply.body.id}`).set('x-user', outsider)).status).toBe(204);
    const denied = await request(app).patch(`/api/posts/${id}`).set('x-user', outsider).send({ body: 'No' });
    expect(denied.status).toBe(403);
    expect((await request(app).patch(`/api/posts/${id}`).send({})).status).toBe(400);
    expect((await request(app).patch(`/api/posts/${id}`).send({ group_id: group })).status).toBe(400);
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    for (const cid of ids) await sql`INSERT INTO post_comments (id, post_id, author_id, body, created_at) VALUES (${cid}, ${id}, ${outsider}, 'Tie', '2025-01-01 00:00:00.123456+00')`;
    const first = await request(app).get(`/api/posts/${id}/comments?limit=2`);
    const next = await request(app).get(`/api/posts/${id}/comments`).query({ limit: 2, after: first.body.next_cursor });
    expect([...first.body.items, ...next.body.items].map((c: any) => c.id)).toEqual(ids.sort());
    expect(next.body.next_cursor).toBeNull();
    expect((await request(app).delete(`/api/comments/${ids[0]}`)).status).toBe(403);
    expect((await request(app).delete(`/api/comments/${ids[0]}`).set('x-user', admin)).status).toBe(204);
    expect((await request(app).delete(`/api/posts/${id}`).set('x-user', outsider)).status).toBe(403);
    expect((await request(app).delete(`/api/posts/${id}`).set('x-user', admin)).status).toBe(204);
    expect((await sql`SELECT id FROM post_comments WHERE post_id = ${id}`)).toHaveLength(0);
  });
  it('keeps committed writes successful when fan-out throws', async () => {
    transportDown = true;
    try {
      const created = await request(app).post('/api/posts').send({ body: 'Fan-out down' });
      expect(created.status).toBe(201); const id = created.body.id;
      expect(await sql`SELECT id FROM posts WHERE body = 'Fan-out down'`).toHaveLength(1);
      expect((await request(app).patch(`/api/posts/${id}`).send({ title: 'Still up' })).status).toBe(200);
      const comment = await request(app).post(`/api/posts/${id}/comments`).send({ body: 'Reply' });
      expect(comment.status).toBe(201); const cid = comment.body.id;
      expect(await sql`SELECT id FROM post_comments WHERE post_id = ${id}`).toHaveLength(1);
      expect((await request(app).patch(`/api/comments/${cid}`).send({ body: 'Edited' })).status).toBe(200);
      expect((await request(app).delete(`/api/comments/${cid}`)).status).toBe(204);
      expect((await request(app).delete(`/api/posts/${id}`)).status).toBe(204);
      expect(await sql`SELECT id FROM posts WHERE id = ${id}`).toHaveLength(0);
    } finally { transportDown = false; }
  });

  // Resolves once `count` of this suite's connections are queued on a row lock.
  async function queued(count: number) {
    for (let i = 0; i < 200; i++) {
      const [r] = await sql`SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name = ${schema} AND wait_event_type = 'Lock'`;
      if (r!.n >= count) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error(`Expected ${count} queued writes`);
  }
  const join = () => sql`INSERT INTO group_members (group_id, user_id) VALUES (${group}, ${member}) ON CONFLICT DO NOTHING`;
  const memberRows = () => sql`SELECT user_id FROM group_members WHERE group_id = ${group} AND user_id = ${member}`;
  const content = async (body: string) => (await sql`SELECT body FROM posts WHERE body = ${body} UNION ALL SELECT body FROM post_comments WHERE body = ${body}`).length;
  async function target(kind: 'post' | 'comment') {
    if (kind === 'post') return { path: '/api/posts', parent: null };
    const parent: string = (await request(app).post('/api/posts').send({ body: 'Parent', group_id: group })).body.id;
    return { path: `/api/posts/${parent}/comments`, parent };
  }
  const write = (path: string, body: string, parent: string | null) => request(app).post(path).set('x-user', member).send(parent ? { body } : { body, group_id: group }).then(r => r);

  it.each(['post', 'comment'] as const)('publishes nothing when removal wins the race against a member %s', async kind => {
    await join();
    const { path, parent } = await target(kind);
    const body = `Removed first ${kind}`, before = events.length;
    let pending!: ReturnType<typeof write>;
    await sql.begin(async tx => {
      await tx`SELECT id FROM activity_groups WHERE id = ${group} FOR UPDATE`;
      await tx`DELETE FROM group_members WHERE group_id = ${group} AND user_id = ${member}`;
      pending = write(path, body, parent);
      await queued(1);
    });
    expect((await pending).status).toBe(403);
    expect(await content(body)).toBe(0);
    expect(events).toHaveLength(before);
  });

  it.each(['post', 'comment'] as const)('keeps a member %s that wins the race, with removal committed after it', async kind => {
    await join();
    const { path, parent } = await target(kind);
    const body = `Written first ${kind}`, before = events.length;
    let pending!: ReturnType<typeof write>, removal!: Promise<request.Response>;
    // Row-lock waiters are served in arrival order, so the write is queued ahead of the removal.
    await sql.begin(async tx => {
      await tx`SELECT id FROM activity_groups WHERE id = ${group} FOR UPDATE`;
      pending = write(path, body, parent);
      await queued(1);
      removal = request(app).delete(`/api/groups/${group}/members/${member}`).then(r => r);
      await queued(2);
    });
    const written = await pending;
    expect(written.status).toBe(201);
    expect((await removal).status).toBe(204);
    expect(await content(body)).toBe(1);
    expect(await memberRows()).toHaveLength(0);
    const id = written.body.id, postId = parent ?? id;
    const published = events.slice(before) as { event: { resource: string } }[];
    expect(published).toHaveLength(2);
    expect(published.find(e => e.event.resource === kind)).toEqual({
      rooms: [`group:${group}`, `post:${postId}`, `user:${parent ? owner : member}`],
      event: { resource: kind, action: 'created', id, group_id: group, ...(parent ? { post_id: parent } : {}) },
    });
  });

  it.each([
    ['patch', 'post'], ['delete', 'post'], ['post', 'comments'], ['patch', 'comment'], ['delete', 'comment'],
  ] as const)('answers its own 404 when the group is deleted mid-%s of a %s', async (method, kind) => {
    const [doomed] = await sql`INSERT INTO activity_groups (created_by, name) VALUES (${owner}, 'Doomed') RETURNING id`;
    const [p] = await sql`INSERT INTO posts (author_id, group_id, body) VALUES (${owner}, ${doomed!.id}, 'Doomed') RETURNING id`;
    const [c] = await sql`INSERT INTO post_comments (post_id, author_id, body) VALUES (${p!.id}, ${owner}, 'Doomed') RETURNING id`;
    const path = kind === 'comment' ? `/api/comments/${c!.id}` : `/api/posts/${p!.id}${kind === 'comments' ? '/comments' : ''}`;
    let pending!: Promise<request.Response>;
    await sql.begin(async tx => {
      await tx`DELETE FROM activity_groups WHERE id = ${doomed!.id}`;
      pending = request(app)[method](path).send(method === 'delete' ? undefined : { body: 'Late' }).then(r => r);
      await queued(1);
    });
    const response = await pending;
    expect(response.status).toBe(404);
    expect(response.body.error).toBe(kind === 'comment' ? 'Comment was not found.' : 'Post was not found.');
  });
});
