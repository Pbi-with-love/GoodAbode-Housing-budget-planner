import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import express from 'express';
import postgres from 'postgres';
import request from 'supertest';
import { createInteractionsRouter } from '../../src/modules/social/interactions.routes.js';
import { createPostsRouter } from '../../src/modules/social/posts.routes.js';
import { LocalDiskStorage } from '../../src/modules/media/index.js';
import { AppError } from '../../src/shared/errors.js';

const url = process.env.SOCIAL_TEST_DATABASE_URL;
const storage = new LocalDiskStorage('/nonexistent-media', '/media');
describe.skipIf(!url)('post list preview_comments against disposable PostgreSQL', () => {
  const schema = `social_previews_${randomUUID().replaceAll('-', '')}`;
  const queries: string[] = [];
  const sql = postgres(url ?? 'postgres://unused', { max: 1, connection: { search_path: schema }, debug: (_c, query) => { queries.push(query); } });
  const author = randomUUID(), viewer = randomUUID(), outsider = randomUUID();
  const app = express(); app.use(express.json());
  const authenticate: express.RequestHandler = (req, _res, next) => { (req as any).user = { id: req.header('x-user') || author }; next(); };
  app.use(createPostsRouter(sql, authenticate, () => {}, storage));
  app.use(createInteractionsRouter(sql, authenticate, () => {}, storage));
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(err instanceof AppError ? err.statusCode : 500).json({ error: err.message }); });
  let group: string;

  async function addPost(minute: number, comments: number, inGroup: string | null = null) {
    const id = randomUUID();
    await sql`INSERT INTO posts (id, author_id, group_id, body, created_at) VALUES (${id}, ${author}, ${inGroup}, ${`post ${minute}`}, ${`2025-02-01 00:0${minute}:00+00`})`;
    const ids: string[] = [];
    for (let n = 1; n <= comments; n++) {
      const cid = randomUUID(); ids.push(cid);
      await sql`INSERT INTO post_comments (id, post_id, author_id, body, created_at) VALUES (${cid}, ${id}, ${viewer}, ${`comment ${n}`}, ${`2025-03-01 00:00:0${n}.123456+00`})`;
    }
    return { id, comments: ids };
  }
  const get = async (path: string, user = author) => {
    const res = await request(app).get(path).set('x-user', user);
    expect([path, res.status]).toEqual([path, 200]); return res.body;
  };
  const byId = (page: any, id: string) => page.items.find((p: any) => p.id === id);

  beforeAll(async () => {
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    await sql`CREATE TABLE users (id uuid PRIMARY KEY, name text NOT NULL, role text NOT NULL DEFAULT 'user')`;
    const setup = postgres(url!, { max: 1, connection: { search_path: schema } });
    try { for (const m of ['0010_social_media', '0011_social_interactions', '0012_post_reactions']) await setup.unsafe(await readFile(new URL(`../../migrations/${m}.sql`, import.meta.url), 'utf8')); }
    finally { await setup.end(); }
    await sql`INSERT INTO users (id, name) VALUES (${author}, 'Author'), (${viewer}, 'Viewer'), (${outsider}, 'Outsider')`;
    const [row] = await sql`INSERT INTO activity_groups (created_by, name) VALUES (${author}, 'Group') RETURNING id`; group = row!.id;
    await sql`INSERT INTO group_members (group_id, user_id) VALUES (${group}, ${viewer})`;
  });
  beforeEach(async () => { await sql`DELETE FROM posts`; });
  afterAll(async () => { await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await sql.end(); });

  it.each([0, 1, 2, 3, 5])('returns the newest two of %i comments, oldest first, in every list', async count => {
    const general = await addPost(1, count), grouped = await addPost(2, count, group);
    for (const [path, target] of [['/api/posts', general], ['/api/me/posts', general], ['/api/me/posts', grouped], [`/api/groups/${group}/posts`, grouped]] as const) {
      const item = byId(await get(path), target.id);
      expect(item.comment_count).toBe(count);
      expect(item.preview_comments.map((c: any) => c.id)).toEqual(target.comments.slice(-2));
      // Exact equality with the comment list proves the shape, timestamps included.
      expect(item.preview_comments).toEqual((await get(`/api/posts/${target.id}/comments`)).items.slice(-2));
    }
  });

  it('breaks equal comment timestamps by id', async () => {
    const p = await addPost(1, 0);
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    for (const id of ids) await sql`INSERT INTO post_comments (id, post_id, author_id, body, created_at) VALUES (${id}, ${p.id}, ${viewer}, 'Tie', '2025-03-01 00:00:00+00')`;
    expect(byId(await get('/api/posts'), p.id).preview_comments.map((c: any) => c.id)).toEqual(ids.sort().slice(-2));
  });

  it('summarises reactions and reports my_reaction for the session user', async () => {
    const p = await addPost(1, 3);
    const [, second, third] = p.comments;
    await sql`INSERT INTO comment_reactions (comment_id, user_id, reaction) VALUES (${third!}, ${author}, 'love'), (${third!}, ${viewer}, 'haha'), (${third!}, ${outsider}, 'love'), (${second!}, ${viewer}, 'wow')`;
    for (const [user, mine] of [[author, [null, 'love']], [viewer, ['wow', 'haha']], [outsider, [null, 'love']]] as const) {
      const previews = byId(await get('/api/posts', user), p.id).preview_comments;
      expect(previews.map((c: any) => c.reactions)).toEqual([{ wow: 1 }, { love: 2, haha: 1 }]);
      expect(previews.map((c: any) => c.my_reaction)).toEqual(mine);
      expect(previews[0].author).toEqual({ id: viewer, name: 'Viewer' });
    }
  });

  it('keeps list visibility: a non-member reads the same group feed, and feeds do not leak', async () => {
    const general = await addPost(1, 1), grouped = await addPost(2, 3, group);
    const member = await get(`/api/groups/${group}/posts`, viewer);
    const other = await get(`/api/groups/${group}/posts`, outsider);
    expect(other).toEqual(member);
    expect(other.items.map((p: any) => p.id)).toEqual([grouped.id]);
    expect((await get('/api/posts', outsider)).items.map((p: any) => p.id)).toEqual([general.id]);
    expect((await get('/api/me/posts', outsider)).items).toEqual([]);
  });

  it('leaves keyset pagination unchanged', async () => {
    const posts = [await addPost(1, 3), await addPost(2, 0), await addPost(3, 4)];
    const first = await get('/api/posts?limit=2');
    const second = await get(`/api/posts?limit=2&before=${first.next_cursor}`);
    expect([...first.items, ...second.items].map((p: any) => p.id)).toEqual(posts.map(p => p.id).reverse());
    expect([...first.items, ...second.items].map((p: any) => p.preview_comments.map((c: any) => c.id))).toEqual(posts.map(p => p.comments.slice(-2)).reverse());
    expect(second.next_cursor).toBeNull();
    expect(first.items[0]).not.toHaveProperty('cursor_time');
  });

  it('reads a page of posts and previews with one query', async () => {
    for (let n = 1; n <= 5; n++) await addPost(n, 3, n > 3 ? group : null);
    // The group feed also keeps its existing group-exists lookup.
    for (const [path, expected] of [['/api/posts', 1], ['/api/me/posts', 1], [`/api/groups/${group}/posts`, 2]] as const) {
      queries.length = 0;
      const page = await get(path);
      expect(page.items.length).toBeGreaterThan(1);
      expect(page.items.every((p: any) => p.preview_comments.length === 2)).toBe(true);
      expect([path, queries.length]).toEqual([path, expected]);
    }
  });

  it('omits preview_comments outside the lists', async () => {
    const created = await request(app).post('/api/posts').send({ body: 'New' });
    const id = created.body.id;
    const patched = await request(app).patch(`/api/posts/${id}`).send({ body: 'Edited' });
    const reacted = await request(app).put(`/api/posts/${id}/reaction`).send({ reaction: 'like' });
    expect([created.status, patched.status, reacted.status]).toEqual([201, 200, 200]);
    for (const body of [created.body, patched.body, reacted.body, await get(`/api/posts/${id}`)]) expect(body).not.toHaveProperty('preview_comments');
  });
});
