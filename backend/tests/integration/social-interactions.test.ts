import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import postgres from 'postgres';
import sharp from 'sharp';
import request from 'supertest';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { LocalDiskStorage, MAX_IMAGE_BYTES, type StorageDriver } from '../../src/modules/media/index.js';
import { createGroupsRouter } from '../../src/modules/social/groups.js';
import { createInteractionsRouter } from '../../src/modules/social/interactions.routes.js';
import { sweepPostMedia } from '../../src/modules/social/media.sweep.js';
import { createPostsRouter } from '../../src/modules/social/posts.routes.js';
import { AppError } from '../../src/shared/errors.js';

const url = process.env.SOCIAL_TEST_DATABASE_URL;
describe.skipIf(!url)('reactions and post images against disposable PostgreSQL', () => {
  const schema = `social_interactions_${randomUUID().replaceAll('-', '')}`;
  const sql = postgres(url ?? 'postgres://unused', { max: 14, connection: { search_path: schema, application_name: schema }, onnotice: () => {} });
  const owner = randomUUID(), member = randomUUID(), outsider = randomUUID(), admin = randomUUID();
  const crowd = Array.from({ length: 10 }, () => randomUUID());
  const events: { rooms: string[]; event: Record<string, unknown> }[] = [];
  let root = '', jpeg: Buffer, group = '';
  let deleteFails = false;
  let disk: LocalDiskStorage;
  const storage: StorageDriver = {
    put: (k, d, t) => disk.put(k, d, t),
    delete: (k) => deleteFails ? Promise.reject(new Error('disk gone')) : disk.delete(k),
    publicUrl: (k) => disk.publicUrl(k),
  };
  const app = express(); app.use(express.json());
  const authenticate: express.RequestHandler = (req, _res, next) => {
    const id = req.header('x-user'); if (!id) return next(AppError.unauthorized('No session.'));
    (req as any).user = { id }; next();
  };
  const publish = (rooms: string[], event: object) => { events.push({ rooms, event: event as Record<string, unknown> }); };
  app.use((req, res, next) => router(req, res, next));
  const router = express.Router();
  app.use(errorHandler);

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'social-media-'));
    disk = new LocalDiskStorage(root, '/media');
    router.use(createPostsRouter(sql, authenticate, publish, storage));
    router.use(createInteractionsRouter(sql, authenticate, publish, storage));
    router.use(createGroupsRouter(sql, authenticate, publish, storage));
    jpeg = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#a33' } }).jpeg().toBuffer();
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    await sql`CREATE TABLE users (id uuid PRIMARY KEY, name text NOT NULL, role text NOT NULL DEFAULT 'user')`;
    const setup = postgres(url!, { max: 1, connection: { search_path: schema }, onnotice: () => {} });
    try {
      await setup.unsafe(await readFile(new URL('../../migrations/0010_social_media.sql', import.meta.url), 'utf8'));
      for (const name of ['0011_social_interactions', '0012_post_reactions']) {
        const migration = await readFile(new URL(`../../migrations/${name}.sql`, import.meta.url), 'utf8');
        await setup.unsafe(migration); await setup.unsafe(migration); // safe to run twice
      }
    } finally { await setup.end(); }
    for (const id of [owner, member, outsider, ...crowd]) await sql`INSERT INTO users (id, name) VALUES (${id}, 'User')`;
    await sql`INSERT INTO users (id, name, role) VALUES (${admin}, 'Admin', 'admin')`;
    const [g] = await sql`INSERT INTO activity_groups (created_by, name) VALUES (${owner}, 'Group') RETURNING id`; group = g!.id;
    await join_(member);
  });
  afterAll(async () => { await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await sql.end(); await rm(root, { recursive: true, force: true }); });

  const as = (user: string) => ({
    get: (p: string) => request(app).get(p).set('x-user', user), post: (p: string) => request(app).post(p).set('x-user', user),
    put: (p: string) => request(app).put(p).set('x-user', user), patch: (p: string) => request(app).patch(p).set('x-user', user),
    delete: (p: string) => request(app).delete(p).set('x-user', user),
  });
  const join_ = (user: string, id = group) => sql`INSERT INTO group_members (group_id, user_id) VALUES (${id}, ${user}) ON CONFLICT DO NOTHING`;
  const leave = (user: string, id = group) => sql`DELETE FROM group_members WHERE group_id = ${id} AND user_id = ${user}`;
  async function newPost(user = owner, groupId: string | null = null) {
    const r = await as(user).post('/api/posts').send({ body: 'Post', group_id: groupId }); expect(r.status).toBe(201); return r.body.id as string;
  }
  async function newComment(post: string, user = owner) {
    const r = await as(user).post(`/api/posts/${post}/comments`).send({ body: 'Comment' }); expect(r.status).toBe(201); return r.body.id as string;
  }
  async function newGroup() {
    const [g] = await sql`INSERT INTO activity_groups (created_by, name) VALUES (${owner}, 'Doomed') RETURNING id`; await join_(member, g!.id); return g!.id as string;
  }
  const upload = (post: string, user = owner, data: Buffer = jpeg) => as(user).post(`/api/posts/${post}/images`).attach('file', data, 'a.jpg').then(r => r);
  const files = async (post: string) => { try { return (await readdir(join(root, 'posts', post))).sort(); } catch { return []; } };
  const count = async (table: 'post_reactions' | 'comment_reactions' | 'post_images', column: string, id: string) =>
    (await sql`SELECT count(*)::int n FROM ${sql(table)} WHERE ${sql(column)} = ${id}`)[0]!.n as number;
  const postReactions = (post: string) => count('post_reactions', 'post_id', post);
  const reactions = (comment: string) => count('comment_reactions', 'comment_id', comment);
  const imageRows = (post: string) => count('post_images', 'post_id', post);
  async function queued(n: number) {
    for (let i = 0; i < 300; i++) {
      const [r] = await sql`SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name = ${schema} AND wait_event_type = 'Lock'`;
      if (r!.n >= n) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error(`Expected ${n} queued writes`);
  }

  describe('post reactions', () => {
    const put = (user: string, id: string, reaction = 'like') => as(user).put(`/api/posts/${id}/reaction`).send({ reaction });
    it('sets, replaces, repeats and removes one reaction, notifying only the post room on real changes', async () => {
      const id = await newPost(); const path = `/api/posts/${id}/reaction`; const before = events.length;
      const love = await put(member, id, 'love');
      expect(love.status).toBe(200); expect(love.body).toMatchObject({ id, reactions: { love: 1 }, my_reaction: 'love', images: [] });
      expect(love.body).not.toHaveProperty('like_count'); expect(love.body).not.toHaveProperty('liked_by_me');
      const haha = await put(member, id, 'haha');
      expect(haha.body.reactions).toEqual({ haha: 1 }); expect(haha.body.my_reaction).toBe('haha');
      const again = await put(member, id, 'haha');
      expect(again.status).toBe(200); expect(again.body).toMatchObject({ reactions: { haha: 1 }, my_reaction: 'haha' });
      expect((await as(member).delete(path)).status).toBe(204);
      expect((await as(member).delete(path)).status).toBe(204);
      expect(await postReactions(id)).toBe(0);
      const read = (await as(member).get(`/api/posts/${id}`)).body;
      expect(read.reactions).toEqual({}); expect(read.my_reaction).toBeNull();
      const event = { rooms: [`post:${id}`], event: { resource: 'post', action: 'updated', id, group_id: null } };
      expect(events.slice(before)).toEqual([event, event, event]);
    });
    it('validates input and identity', async () => {
      const id = await newPost(); const path = `/api/posts/${id}/reaction`; const before = events.length;
      for (const body of [{ reaction: 'angry' }, { reaction: 'love', extra: 1 }, {}]) expect((await as(member).put(path).send(body)).status).toBe(400);
      expect((await request(app).put(path).send({ reaction: 'love' })).status).toBe(401);
      expect((await request(app).delete(path)).status).toBe(401);
      expect((await as(member).put('/api/posts/nope/reaction').send({ reaction: 'love' })).status).toBe(400);
      expect((await as(member).delete('/api/posts/nope/reaction')).status).toBe(400);
      expect((await put(member, randomUUID())).status).toBe(404);
      expect((await as(member).delete(`/api/posts/${randomUUID()}/reaction`)).status).toBe(404);
      expect((await as(member).put(`/api/posts/${id}/like`)).status).toBe(404);
      await expect(sql`INSERT INTO post_reactions (post_id, user_id, reaction) VALUES (${id}, ${member}, 'angry')`).rejects.toThrow();
      expect(events).toHaveLength(before);
    });
    it('requires membership to react to a group post but not to remove the reaction', async () => {
      const id = await newPost(owner, group); const path = `/api/posts/${id}/reaction`; const before = events.length;
      expect((await put(outsider, id)).status).toBe(403);
      expect(await postReactions(id)).toBe(0); expect(events).toHaveLength(before);
      await join_(outsider);
      expect((await put(outsider, id)).status).toBe(200);
      await leave(outsider);
      expect((await as(outsider).delete(path)).status).toBe(204); expect(await postReactions(id)).toBe(0);
      expect(events.at(-1)).toEqual({ rooms: [`post:${id}`], event: { resource: 'post', action: 'updated', id, group_id: group } });
    });
    it('summarises per viewer on every route that returns a post', async () => {
      const id = await newPost(member, group);
      await put(owner, id, 'wow');
      const find = (r: request.Response) => r.body.items.find((p: any) => p.id === id);
      for (const path of [`/api/groups/${group}/posts`, '/api/me/posts']) {
        expect(find(await as(member).get(path))).toMatchObject({ reactions: { wow: 1 }, my_reaction: null, images: [] });
      }
      expect(find(await as(owner).get(`/api/groups/${group}/posts`))).toMatchObject({ reactions: { wow: 1 }, my_reaction: 'wow' });
      expect((await put(member, id, 'sad')).body.reactions).toEqual({ wow: 1, sad: 1 });
      expect((await as(owner).get(`/api/posts/${id}`)).body).toMatchObject({ reactions: { wow: 1, sad: 1 }, my_reaction: 'wow' });
      expect((await as(member).patch(`/api/posts/${id}`).send({ body: 'Edited' })).body).toMatchObject({ reactions: { wow: 1, sad: 1 }, my_reaction: 'sad', images: [] });
      const general = await as(member).post('/api/posts').send({ body: 'New' });
      expect(general.body.reactions).toEqual({}); expect(general.body.my_reaction).toBeNull();
      await put(member, general.body.id, 'love');
      expect((await as(member).get('/api/posts')).body.items.find((p: any) => p.id === general.body.id)).toMatchObject({ reactions: { love: 1 }, my_reaction: 'love' });
    });
    it('keeps one row for parallel retries by one user and one per user for many', async () => {
      const id = await newPost(); const before = events.length;
      const same = await Promise.all(Array.from({ length: 10 }, () => put(member, id)));
      expect(same.map(r => r.status)).toEqual(Array(10).fill(200));
      expect(await postReactions(id)).toBe(1); expect(events).toHaveLength(before + 1);
      const many = await Promise.all(crowd.map(u => put(u, id)));
      expect(many.map(r => r.status)).toEqual(Array(10).fill(200));
      expect((await as(member).get(`/api/posts/${id}`)).body.reactions).toEqual({ like: 11 });
    });
    it('keeps at most one row under parallel changes and removal', async () => {
      const id = await newPost(); const path = `/api/posts/${id}/reaction`;
      for (let i = 0; i < 10; i++) {
        const two = await Promise.all([put(member, id, 'love'), put(member, id, 'haha')]);
        expect(two.map(r => r.status)).toEqual([200, 200]); expect(await postReactions(id)).toBe(1);
        const [set, removed] = await Promise.all([put(member, id, 'wow'), as(member).delete(path)]);
        expect([set.status, removed.status]).toEqual([200, 204]);
        const rows = await sql`SELECT reaction FROM post_reactions WHERE post_id = ${id}`;
        expect(rows.map(r => r.reaction)).toEqual(rows.length ? ['wow'] : []);
      }
    });
    it('answers 403 when a member removal wins the race, and keeps the reaction when it loses', async () => {
      const id = await newPost(owner, group);
      await join_(outsider);
      let pending!: Promise<request.Response>;
      await sql.begin(async tx => {
        await tx`DELETE FROM group_members WHERE group_id = ${group} AND user_id = ${outsider}`;
        pending = put(outsider, id).then(r => r);
        await queued(1);
      });
      expect((await pending).status).toBe(403); expect(await postReactions(id)).toBe(0);
      await join_(outsider);
      const [react, removal] = await Promise.all([put(outsider, id), as(owner).delete(`/api/groups/${group}/members/${outsider}`)]);
      expect(removal.status).toBe(204); expect([200, 403]).toContain(react.status);
      expect(await postReactions(id)).toBe(react.status === 200 ? 1 : 0);
    });
    it.each(['post', 'comment'] as const)('does not deadlock a %s reaction against a group delete', async kind => {
      const doomed = await newGroup(); const id = await newPost(owner, doomed); const comment = await newComment(id);
      let pending!: Promise<request.Response>;
      // The cascade removes memberships before posts; reproduce that order with the write queued in between.
      await sql.begin(async tx => {
        await tx`SELECT id FROM activity_groups WHERE id = ${doomed} FOR UPDATE`;
        await tx`DELETE FROM group_members WHERE group_id = ${doomed}`;
        pending = (kind === 'post' ? put(member, id, 'wow')
          : as(member).put(`/api/comments/${comment}/reaction`).send({ reaction: 'wow' })).then(r => r);
        await queued(1);
        await tx`DELETE FROM activity_groups WHERE id = ${doomed}`;
      });
      expect((await pending).status).toBe(404);
    });
    it.each(['post', 'comment'] as const)('answers 404 and leaves no row when a post delete wins against a %s reaction', async kind => {
      const id = await newPost(); const comment = await newComment(id);
      let pending!: Promise<request.Response>;
      await sql.begin(async tx => {
        await tx`DELETE FROM posts WHERE id = ${id}`;
        pending = (kind === 'post' ? put(member, id, 'sad')
          : as(member).put(`/api/comments/${comment}/reaction`).send({ reaction: 'sad' })).then(r => r);
        await queued(1);
      });
      expect((await pending).status).toBe(404);
      expect(await postReactions(id) + await reactions(comment)).toBe(0);
    });
  });

  describe('comment reactions', () => {
    it('sets, changes, repeats and removes one reaction', async () => {
      const post = await newPost(); const id = await newComment(post); const path = `/api/comments/${id}/reaction`; const before = events.length;
      const love = await as(member).put(path).send({ reaction: 'love' });
      expect(love.status).toBe(200); expect(love.body).toMatchObject({ id, reactions: { love: 1 }, my_reaction: 'love' });
      const haha = await as(member).put(path).send({ reaction: 'haha' });
      expect(haha.body.reactions).toEqual({ haha: 1 }); expect(haha.body.my_reaction).toBe('haha');
      expect((await as(member).put(path).send({ reaction: 'haha' })).status).toBe(200);
      expect((await as(member).delete(path)).status).toBe(204);
      expect((await as(member).delete(path)).status).toBe(204);
      const [read] = (await as(member).get(`/api/posts/${post}/comments`)).body.items;
      expect(read.reactions).toEqual({}); expect(read.my_reaction).toBeNull();
      const event = { rooms: [`post:${post}`], event: { resource: 'comment', action: 'updated', id, post_id: post, group_id: null } };
      expect(events.slice(before)).toEqual([event, event, event]);
    });
    it('validates input and identity', async () => {
      const id = await newComment(await newPost()); const path = `/api/comments/${id}/reaction`; const before = events.length;
      for (const body of [{ reaction: 'angry' }, { reaction: 'love', extra: 1 }, {}]) expect((await as(member).put(path).send(body)).status).toBe(400);
      expect((await request(app).put(path).send({ reaction: 'love' })).status).toBe(401);
      expect((await request(app).delete(path)).status).toBe(401);
      expect((await as(member).put('/api/comments/nope/reaction').send({ reaction: 'love' })).status).toBe(400);
      expect((await as(member).put(`/api/comments/${randomUUID()}/reaction`).send({ reaction: 'love' })).status).toBe(404);
      expect((await as(member).delete(`/api/comments/${randomUUID()}/reaction`)).status).toBe(404);
      await expect(sql`INSERT INTO comment_reactions (comment_id, user_id, reaction) VALUES (${id}, ${member}, 'angry')`).rejects.toThrow();
      expect(events).toHaveLength(before);
    });
    it('requires membership to react on group content but not to remove the reaction', async () => {
      const post = await newPost(owner, group); const id = await newComment(post); const path = `/api/comments/${id}/reaction`; const before = events.length;
      expect((await as(outsider).put(path).send({ reaction: 'like' })).status).toBe(403);
      expect(await reactions(id)).toBe(0); expect(events).toHaveLength(before);
      await join_(outsider); expect((await as(outsider).put(path).send({ reaction: 'like' })).status).toBe(200); await leave(outsider);
      expect((await as(outsider).delete(path)).status).toBe(204); expect(await reactions(id)).toBe(0);
    });
    it('summarises per viewer in lists and edits', async () => {
      const post = await newPost(); const id = await newComment(post, member); const path = `/api/comments/${id}/reaction`;
      await as(owner).put(path).send({ reaction: 'love' }); await as(member).put(path).send({ reaction: 'wow' }); await as(outsider).put(path).send({ reaction: 'love' });
      const [mine] = (await as(member).get(`/api/posts/${post}/comments`)).body.items;
      expect(mine.reactions).toEqual({ love: 2, wow: 1 }); expect(mine.my_reaction).toBe('wow');
      expect((await as(admin).get(`/api/posts/${post}/comments`)).body.items[0].my_reaction).toBeNull();
      expect((await as(member).patch(`/api/comments/${id}`).send({ body: 'Edited' })).body).toMatchObject({ reactions: { love: 2, wow: 1 }, my_reaction: 'wow' });
      const fresh = await as(owner).post(`/api/posts/${post}/comments`).send({ body: 'Fresh' });
      expect(fresh.body.reactions).toEqual({}); expect(fresh.body.my_reaction).toBeNull();
    });
    it('keeps at most one row under parallel changes and removal', async () => {
      const id = await newComment(await newPost()); const path = `/api/comments/${id}/reaction`;
      for (let i = 0; i < 10; i++) {
        const two = await Promise.all([as(member).put(path).send({ reaction: 'love' }), as(member).put(path).send({ reaction: 'haha' })]);
        expect(two.map(r => r.status)).toEqual([200, 200]); expect(await reactions(id)).toBe(1);
        const [set, removed] = await Promise.all([as(member).put(path).send({ reaction: 'wow' }), as(member).delete(path)]);
        expect([set.status, removed.status]).toEqual([200, 204]);
        const rows = await sql`SELECT reaction FROM comment_reactions WHERE comment_id = ${id}`;
        expect(rows.map(r => r.reaction)).toEqual(rows.length ? ['wow'] : []);
      }
    });
    it('does not deadlock against deletion of the comment', async () => {
      const post = await newPost(owner, group);
      for (let i = 0; i < 8; i++) {
        const id = await newComment(post);
        const [react, removed] = await Promise.all([as(member).put(`/api/comments/${id}/reaction`).send({ reaction: 'like' }), as(owner).delete(`/api/comments/${id}`)]);
        expect(removed.status).toBe(204); expect([200, 404]).toContain(react.status); expect(await reactions(id)).toBe(0);
      }
    });
    it('cascades with the comment, post and group', async () => {
      const doomed = await newGroup(); const post = await newPost(owner, doomed);
      const a = await newComment(post), b = await newComment(post);
      for (const c of [a, b]) await as(member).put(`/api/comments/${c}/reaction`).send({ reaction: 'sad' });
      await as(member).put(`/api/posts/${post}/reaction`).send({ reaction: 'love' });
      expect((await as(owner).delete(`/api/comments/${a}`)).status).toBe(204); expect(await reactions(a)).toBe(0);
      expect((await as(owner).delete(`/api/groups/${doomed}`)).status).toBe(204);
      expect(await reactions(b) + await postReactions(post)).toBe(0);
      const general = await newPost(); const c = await newComment(general);
      await as(member).put(`/api/comments/${c}/reaction`).send({ reaction: 'sad' }); await as(member).put(`/api/posts/${general}/reaction`).send({ reaction: 'love' });
      expect((await as(owner).delete(`/api/posts/${general}`)).status).toBe(204);
      expect(await reactions(c) + await postReactions(general)).toBe(0);
    });
  });

  describe('post images', () => {
    it('uploads an image with three variants and shows it on the post', async () => {
      const id = await newPost(member, group); const before = events.length;
      const r = await upload(id, member);
      expect(r.status).toBe(201);
      const image = r.body;
      const url_ = (size: string) => `/media/posts/${id}/${image.id}-${size}.webp`;
      expect(image).toEqual({ id: image.id, urls: { thumb: url_('thumb'), medium: url_('medium'), large: url_('large') }, width: 40, height: 30, display_order: 0 });
      expect(await files(id)).toEqual(['large', 'medium', 'thumb'].map(s => `${image.id}-${s}.webp`));
      expect(events.slice(before)).toEqual([{ rooms: [`group:${group}`, `post:${id}`, `user:${member}`], event: { resource: 'post', action: 'updated', id, group_id: group } }]);
      expect((await as(owner).get(`/api/posts/${id}`)).body.images).toEqual([image]);
      expect((await as(owner).get(`/api/groups/${group}/posts`)).body.items.find((p: any) => p.id === id).images).toEqual([image]);
      expect((await as(owner).put(`/api/posts/${id}/reaction`).send({ reaction: 'like' })).body.images).toEqual([image]);
    });
    it('stops at four images and rejects bad uploads without leaving files', async () => {
      const id = await newPost();
      for (let i = 0; i < 4; i++) expect((await upload(id)).body.display_order).toBe(i);
      const before = events.length;
      const fifth = await upload(id);
      expect(fifth.status).toBe(409); expect(fifth.body.code).toBe('image_limit');
      expect(await files(id)).toHaveLength(12);
      const other = await newPost();
      const code = (r: request.Response) => [r.status, r.body.code];
      const big = Buffer.alloc(MAX_IMAGE_BYTES + 1); jpeg.copy(big);
      expect(code(await upload(other, owner, big))).toEqual([413, 'image_too_large']);
      expect(code(await upload(other, owner, Buffer.alloc(MAX_IMAGE_BYTES + 2 * 1024 * 1024)))).toEqual([413, 'image_too_large']);
      expect(code(await upload(other, owner, Buffer.from('hello')))).toEqual([415, 'unsupported_image_type']);
      expect(code(await as(owner).post(`/api/posts/${other}/images`).field('note', 'x'))).toEqual([400, 'image_file_required']);
      expect(code(await as(owner).post(`/api/posts/${other}/images`).set('content-type', 'multipart/form-data; boundary=x').send('garbage'))).toEqual([400, 'invalid_multipart']);
      expect(await files(other)).toEqual([]);
      expect(events.slice(before).filter(e => e.event.action === 'updated')).toEqual([]);
    });
    it('only lets the author, still a member, manage images', async () => {
      await join_(outsider);
      const id = await newPost(outsider, group); const image = (await upload(id, outsider)).body.id;
      const writes = (user: string) => Promise.all([
        upload(id, user), as(user).delete(`/api/posts/${id}/images/${image}`).then(r => r),
        as(user).put(`/api/posts/${id}/images/order`).send({ image_ids: [image] }).then(r => r),
      ]).then(all => all.map(r => r.status));
      const before = events.length;
      expect(await writes(owner)).toEqual([403, 403, 403]); // group owner
      expect(await writes(admin)).toEqual([403, 403, 403]); // platform admin
      await leave(outsider);
      expect(await writes(outsider)).toEqual([403, 403, 403]);
      expect(await files(id)).toHaveLength(3); expect(events).toHaveLength(before);
      const gone = randomUUID();
      expect((await upload(gone)).status).toBe(404);
      expect((await as(owner).delete(`/api/posts/${gone}/images/${image}`)).status).toBe(404);
      expect((await as(owner).put(`/api/posts/${gone}/images/order`).send({ image_ids: [] })).status).toBe(404);
      expect((await request(app).post(`/api/posts/${id}/images`)).status).toBe(401);
      expect((await upload('nope')).status).toBe(400);
    });
    it('rechecks authorship under the lock and cleans up when it fails', async () => {
      await join_(outsider);
      const id = await newPost(outsider, group);
      let pending!: ReturnType<typeof upload>;
      await sql.begin(async tx => {
        await tx`SELECT id FROM activity_groups WHERE id = ${group} FOR UPDATE`;
        pending = upload(id, outsider);
        await queued(1);
        await tx`DELETE FROM group_members WHERE group_id = ${group} AND user_id = ${outsider}`;
      });
      expect((await pending).status).toBe(403);
      expect(await imageRows(id)).toBe(0); expect(await files(id)).toEqual([]);
    });
    it('gives the last slot to exactly one of two concurrent uploads', async () => {
      const id = await newPost();
      for (let i = 0; i < 3; i++) await upload(id);
      const two = await Promise.all([upload(id), upload(id)]);
      expect(two.map(r => r.status).sort()).toEqual([201, 409]);
      expect(await imageRows(id)).toBe(4); expect(await files(id)).toHaveLength(12);
      const empty = await newPost();
      const burst = await Promise.all(Array.from({ length: 7 }, () => upload(empty)));
      expect(burst.map(r => r.status).sort()).toEqual([201, 201, 201, 201, 409, 409, 409]);
      expect(await files(empty)).toHaveLength(12);
      expect((await sql`SELECT display_order FROM post_images WHERE post_id = ${empty} ORDER BY display_order`).map(r => r.display_order)).toEqual([0, 1, 2, 3]);
    });
    it.each([['post', 'upload'], ['post', 'delete'], ['group', 'upload'], ['group', 'delete']] as const)('leaves nothing behind when an upload races a %s delete and the %s goes first', async (kind, first) => {
      const doomed = kind === 'group' ? await newGroup() : null; const id = await newPost(owner, doomed);
      const remove = () => as(owner).delete(kind === 'group' ? `/api/groups/${doomed}` : `/api/posts/${id}`).then(r => r);
      let uploading!: ReturnType<typeof upload>, removing!: ReturnType<typeof remove>;
      await sql.begin(async tx => {
        if (doomed) await tx`SELECT id FROM activity_groups WHERE id = ${doomed} FOR UPDATE`;
        else await tx`SELECT id FROM posts WHERE id = ${id} FOR UPDATE`;
        if (first === 'upload') { uploading = upload(id); await queued(1); removing = remove(); }
        else { removing = remove(); await queued(1); uploading = upload(id); }
        await queued(2);
      });
      expect((await removing).status).toBe(204);
      expect((await uploading).status).toBe(first === 'upload' ? 201 : 404);
      expect(await imageRows(id)).toBe(0); expect(await files(id)).toEqual([]);
    });
    it('deletes an image, compacts the order and reorders', async () => {
      const id = await newPost(); const ids: string[] = [];
      for (let i = 0; i < 3; i++) ids.push((await upload(id)).body.id);
      const [a, b, c] = ids as [string, string, string];
      const other = await newPost(); const foreign = (await upload(other)).body.id;
      const missing = await as(owner).delete(`/api/posts/${id}/images/${foreign}`);
      expect([missing.status, missing.body.code]).toEqual([404, 'image_not_found']);
      expect((await as(owner).delete(`/api/posts/${id}/images/nope`)).status).toBe(400);
      const before = events.length;
      expect((await as(owner).delete(`/api/posts/${id}/images/${a}`)).status).toBe(204);
      expect(await files(id)).toHaveLength(6);
      const order = `/api/posts/${id}/images/order`;
      expect((await as(owner).get(`/api/posts/${id}`)).body.images.map((i: any) => [i.id, i.display_order])).toEqual([[b, 0], [c, 1]]);
      const swapped = await as(owner).put(order).send({ image_ids: [c, b] });
      expect(swapped.status).toBe(200); expect(swapped.body.map((i: any) => [i.id, i.display_order])).toEqual([[c, 0], [b, 1]]);
      expect(swapped.body[0].urls.thumb).toBe(`/media/posts/${id}/${c}-thumb.webp`);
      expect((await as(owner).put(order).send({ image_ids: [c, b] })).status).toBe(200); // unchanged: no event
      for (const body of [{ image_ids: [c] }, { image_ids: [c, c] }, { image_ids: [c, foreign] }, { image_ids: [c, b, a, foreign, randomUUID()] }, { image_ids: ['x'] }, { image_ids: [b, c], extra: 1 }, {}]) {
        const r = await as(owner).put(order).send(body);
        expect([r.status, r.body.code]).toEqual([400, 'invalid_image_order']);
      }
      expect((await as(owner).get(`/api/posts/${id}`)).body.images.map((i: any) => i.id)).toEqual([c, b]);
      const event = { rooms: ['feed', `post:${id}`, `user:${owner}`], event: { resource: 'post', action: 'updated', id, group_id: null } };
      expect(events.slice(before)).toEqual([event, event]);
    });
    it('removes files after post and group deletion, and still answers 204 when storage fails', async () => {
      const doomed = await newGroup(); const a = await newPost(owner, doomed), b = await newPost(member, doomed), c = await newPost();
      await upload(a); await upload(b, member); await upload(c);
      expect((await as(member).delete(`/api/groups/${doomed}`)).status).toBe(403);
      expect(await files(a)).toHaveLength(3);
      expect((await as(owner).delete(`/api/groups/${doomed}`)).status).toBe(204);
      expect([...await files(a), ...await files(b)]).toEqual([]);
      expect((await as(owner).delete(`/api/posts/${c}`)).status).toBe(204);
      expect(await files(c)).toEqual([]);
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const other = await newGroup(); const d = await newPost(owner, other), e = await newPost(), f = await newPost();
        await upload(d); await upload(e); const image = (await upload(f)).body.id;
        deleteFails = true;
        expect((await as(owner).delete(`/api/groups/${other}`)).status).toBe(204);
        expect((await as(owner).delete(`/api/posts/${e}`)).status).toBe(204);
        expect((await as(owner).delete(`/api/posts/${f}/images/${image}`)).status).toBe(204);
        expect(log).toHaveBeenCalled();
      } finally { deleteFails = false; log.mockRestore(); }
    });
    it('sweeps only files without a row', async () => {
      const id = await newPost(); const image = (await upload(id)).body.id;
      const orphan = `posts/${id}/${randomUUID()}`;
      await disk.put(`${orphan}-thumb.webp`, jpeg, 'image/webp');
      await sweepPostMedia(sql, root, Date.now() + 25 * 60 * 60 * 1000);
      expect(await files(id)).toEqual(['large', 'medium', 'thumb'].map(s => `${image}-${s}.webp`));
    });
  });
});
