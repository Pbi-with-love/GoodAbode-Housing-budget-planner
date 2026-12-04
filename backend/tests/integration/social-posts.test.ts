import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import express from 'express';
import postgres from 'postgres';
import request from 'supertest';
import { createPostsRouter } from '../../src/modules/social/posts.routes.js';
import { AppError } from '../../src/shared/errors.js';

const url = process.env.SOCIAL_TEST_DATABASE_URL;
describe.skipIf(!url)('posts and comments against disposable PostgreSQL', () => {
  const schema = `social_posts_${randomUUID().replaceAll('-', '')}`;
  const sql = postgres(url ?? 'postgres://unused', { max: 1, connection: { search_path: schema } });
  const owner = randomUUID(), member = randomUUID(), outsider = randomUUID(), admin = randomUUID();
  const events: unknown[] = [];
  let transportDown = false;
  const app = express(); app.use(express.json());
  app.use(createPostsRouter(sql, (req, _res, next) => { (req as any).user = { id: req.header('x-user') || owner }; next(); }, (rooms, event) => { if (transportDown) throw new Error('fan-out unavailable'); events.push({ rooms, event }); }));
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(err instanceof AppError ? err.statusCode : 500).json({ error: err.message }); });
  let group: string;
  beforeAll(async () => {
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    await sql`CREATE TABLE users (id uuid PRIMARY KEY, name text NOT NULL, role text NOT NULL DEFAULT 'user')`;
    await sql.unsafe(await readFile(new URL('../../migrations/0010_social_media.sql', import.meta.url), 'utf8'));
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
    expect(events.length).toBe(6);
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

});
