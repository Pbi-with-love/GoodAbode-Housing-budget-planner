import { Router, type Request, type RequestHandler } from 'express';
import type postgres from 'postgres';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { requiredUuid } from '../../shared/query.js';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { toListingImage, type ImageRecord } from '../housing/housing.model.js';
import type { StorageDriver } from '../media/index.js';
import type { SocialPublish } from './events.js';
import { removePostImageFiles } from './post-media.js';
import { reactionFields } from './reactions.js';

export type Db = postgres.Sql | postgres.TransactionSql;
export type Row = Record<string, any>;
const postInput = z.object({ body: z.string().trim().min(1), title: z.string().nullable().optional(), group_id: z.string().uuid().nullable().optional() }).strict();
const postPatch = z.object({ body: z.string().trim().min(1).optional(), title: z.string().nullable().optional() }).strict().refine(v => Object.keys(v).length > 0);
const commentInput = z.object({ body: z.string().trim().min(1) }).strict();
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value); if (!result.success) throw AppError.badRequest('Invalid request body.'); return result.data;
}
export function actor(req: Request) { return (req as AuthenticatedRequest).user.id; }
function paging(query: Request['query'], key: 'before' | 'after') {
  const raw = query.limit;
  if (raw !== undefined && (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw) || Number(raw) > 100)) throw AppError.badRequest('Invalid limit.');
  const limit = raw === undefined ? 20 : Number(raw);
  const cursor = query[key];
  if (cursor === undefined) return { limit, time: null, id: null };
  try {
    if (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw Error();
    const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!Array.isArray(decoded) || decoded.length !== 2 || typeof decoded[0] !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(decoded[0]) || (!Number.isFinite(Date.parse(decoded[0])) || new Date(decoded[0]).toISOString().slice(0, 19) !== decoded[0].slice(0, 19))) throw Error();
    return { limit, time: decoded[0] as string, id: requiredUuid(decoded[1], 'Cursor ID') };
  } catch { throw AppError.badRequest('Invalid cursor.'); }
}
function page(rows: Row[], limit: number) {
  const more = rows.length > limit; const items = rows.slice(0, limit);
  const last = items.at(-1);
  const next_cursor = more && last ? Buffer.from(JSON.stringify([last.cursor_time, last.id])).toString('base64url') : null;
  return { items: items.map(({ cursor_time: _, ...item }) => item), next_cursor };
}
const time = (db: Db) => db`to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
// Viewer-dependent fields use subqueries, so every list stays one query per page.
const postFields = (db: Db, viewer: string) => db`p.id, p.group_id, json_build_object('id', u.id, 'name', u.name) author, p.title, p.body,
  (SELECT count(*)::int FROM post_comments c WHERE c.post_id = p.id) comment_count, p.created_at, p.updated_at,
  ${reactionFields(db, 'post', viewer)},
  COALESCE((SELECT json_agg(json_build_object('id', i.id, 'storage_key', i.storage_key, 'width', i.width,
    'height', i.height, 'display_order', i.display_order) ORDER BY i.display_order)
    FROM post_images i WHERE i.post_id = p.id), '[]') images`;
const commentFields = (db: Db, viewer: string) => db`c.id, c.post_id, json_build_object('id', u.id, 'name', u.name) author, c.body, c.created_at, c.updated_at,
  ${reactionFields(db, 'comment', viewer)}`;
// Lists only: the two newest comments, in reading order. post_comments_post_idx scanned backward serves the inner LIMIT.
const previewComments = (db: Db, viewer: string) => db`COALESCE((SELECT json_agg(n ORDER BY n.created_at, n.id) FROM (
  SELECT ${commentFields(db, viewer)} FROM post_comments c JOIN users u ON u.id = c.author_id
  WHERE c.post_id = p.id ORDER BY c.created_at DESC, c.id DESC LIMIT 2) n), '[]') preview_comments`;
// Timestamps arrive as JSON text here; parse them as the driver does so they match the comment routes.
const withPreviewDates = (row: Row): Row => ({ ...row, preview_comments: (row.preview_comments as Row[]).map(c => ({ ...c, created_at: new Date(c.created_at), updated_at: new Date(c.updated_at) })) });
const withImages = (storage: StorageDriver) => (row: Row): Row => ({ ...row, images: (row.images as ImageRecord[]).map(i => toListingImage(storage, i)) });
export async function post(db: Db, storage: StorageDriver, id: string, viewer: string): Promise<Row> {
  const [row] = await db<Row[]>`SELECT ${postFields(db, viewer)} FROM posts p JOIN users u ON u.id = p.author_id WHERE p.id = ${id}`;
  if (!row) throw AppError.notFound('Post was not found.'); return withImages(storage)(row);
}
export async function comment(db: Db, id: string, viewer: string): Promise<Row> {
  const [row] = await db<Row[]>`SELECT ${commentFields(db, viewer)} FROM post_comments c JOIN users u ON u.id = c.author_id WHERE c.id = ${id}`;
  if (!row) throw AppError.notFound('Comment was not found.'); return row;
}
export async function lockGroup(db: Db, group: string | null, missing = 'Group was not found.') {
  if (group) { const rows = await db`SELECT id FROM activity_groups WHERE id = ${group} FOR UPDATE`; if (!rows.length) throw AppError.notFound(missing); }
}
async function role(db: Db, group: string | null, user: string) {
  if (!group) return null;
  const [r] = await db<Row[]>`SELECT role FROM group_members WHERE group_id = ${group} AND user_id = ${user}`; return r?.role ?? null;
}
export async function membership(db: Db, group: string | null, user: string) {
  if (group && !await role(db, group, user)) throw AppError.forbidden('Group membership is required.');
}
async function canDelete(db: Db, group: string | null, user: string, author: string) {
  if (user === author) return;
  const [u] = await db<Row[]>`SELECT role FROM users WHERE id = ${user}`;
  if (u?.role === 'admin' || ['owner', 'admin'].includes(await role(db, group, user))) return;
  throw AppError.forbidden('You do not have permission to do this.');
}
const noStore: RequestHandler = (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); };
export function rooms(group: string | null, postId: string, author: string) { return [group ? `group:${group}` : 'feed', `post:${postId}`, `user:${author}`]; }
export function createPostsRouter(sql: postgres.Sql, authenticate: RequestHandler, publish: SocialPublish, storage: StorageDriver): Router {
  const router = Router();
  // Notifications are best-effort hints; a transport failure cannot undo a commit.
  const emit: SocialPublish = (targets, event) => { try { publish(targets, event); } catch { /* committed write remains successful */ } };
  async function list(req: Request, mode: 'feed' | 'group' | 'mine') {
    const { limit, time: before, id } = paging(req.query, 'before');
    const group = mode === 'group' ? requiredUuid(req.params.groupId, 'Group ID') : null;
    if (group && !(await sql`SELECT id FROM activity_groups WHERE id = ${group}`).length) throw AppError.notFound('Group was not found.');
    const user = actor(req);
    const rows = await sql<Row[]>`SELECT ${postFields(sql, user)}, ${previewComments(sql, user)}, ${time(sql)} cursor_time
      FROM posts p JOIN users u ON u.id = p.author_id
      WHERE ${mode === 'feed' ? sql`p.group_id IS NULL` : mode === 'group' ? sql`p.group_id = ${group}` : sql`p.author_id = ${user}`}
      ${before === null ? sql`` : sql`AND (p.created_at, p.id) < (${before}::text::timestamptz, ${id}::uuid)`}
      ORDER BY p.created_at DESC, p.id DESC LIMIT ${limit + 1}`;
    const result = page(rows, limit);
    return { ...result, items: result.items.map(withImages(storage)).map(withPreviewDates) };
  }
  router.get('/api/posts', noStore, authenticate, async (req, res) => { res.json(await list(req, 'feed')); });
  router.get('/api/groups/:groupId/posts', noStore, authenticate, async (req, res) => { res.json(await list(req, 'group')); });
  router.get('/api/me/posts', noStore, authenticate, async (req, res) => { res.json(await list(req, 'mine')); });
  router.post('/api/posts', authenticate, async (req, res) => {
    const input = parse(postInput, req.body); const user = actor(req); const group = input.group_id ?? null;
    const result = await sql.begin(async db => { await lockGroup(db, group); await membership(db, group, user);
      const [r] = await db<Row[]>`INSERT INTO posts (author_id, group_id, title, body) VALUES (${user}, ${group}, ${input.title ?? null}, ${input.body}) RETURNING id`;
      return post(db, storage, r!.id, user); });
    emit(rooms(group, result.id, user), { resource: 'post', action: 'created', id: result.id, group_id: group }); res.status(201).json(result);
  });
  router.get('/api/posts/:postId', noStore, authenticate, async (req, res) => { res.json(await post(sql, storage, requiredUuid(req.params.postId, 'Post ID'), actor(req))); });
  router.patch('/api/posts/:postId', authenticate, async (req, res) => {
    const id = requiredUuid(req.params.postId, 'Post ID'); const input = parse(postPatch, req.body); const user = actor(req);
    const result = await sql.begin(async db => {
      const [initial] = await db<Row[]>`SELECT group_id FROM posts WHERE id = ${id}`; if (!initial) throw AppError.notFound('Post was not found.');
      await lockGroup(db, initial.group_id, 'Post was not found.'); const [p] = await db<Row[]>`SELECT * FROM posts WHERE id = ${id} FOR UPDATE`; if (!p) throw AppError.notFound('Post was not found.');
      if (p.author_id !== user) throw AppError.forbidden('Only the author can edit this post.'); await membership(db, p.group_id, user);
      await db`UPDATE posts SET body = ${input.body ?? p.body}, title = ${input.title === undefined ? p.title : input.title} WHERE id = ${id}`; return post(db, storage, id, user);
    });
    emit(rooms(result.group_id, id, user), { resource: 'post', action: 'updated', id, group_id: result.group_id }); res.json(result);
  });
  router.delete('/api/posts/:postId', authenticate, async (req, res) => {
    const id = requiredUuid(req.params.postId, 'Post ID'); const user = actor(req);
    const p = await sql.begin(async db => { const [initial] = await db<Row[]>`SELECT group_id FROM posts WHERE id = ${id}`; if (!initial) throw AppError.notFound('Post was not found.');
      await lockGroup(db, initial.group_id, 'Post was not found.'); const [row] = await db<Row[]>`SELECT * FROM posts WHERE id = ${id} FOR UPDATE`; if (!row) throw AppError.notFound('Post was not found.');
      await canDelete(db, row.group_id, user, row.author_id);
      const images = await db<Row[]>`SELECT storage_key FROM post_images WHERE post_id = ${id}`;
      await db`DELETE FROM posts WHERE id = ${id}`; return { ...row, keys: images.map(i => i.storage_key as string) } as Row; });
    await removePostImageFiles(storage, p.keys);
    emit(rooms(p.group_id, id, p.author_id), { resource: 'post', action: 'deleted', id, group_id: p.group_id }); res.status(204).send();
  });
  router.get('/api/posts/:postId/comments', noStore, authenticate, async (req, res) => {
    const id = requiredUuid(req.params.postId, 'Post ID'); const { limit, time: after, id: cursorId } = paging(req.query, 'after'); await post(sql, storage, id, actor(req));
    const rows = await sql<Row[]>`SELECT ${commentFields(sql, actor(req))},
      to_char(c.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') cursor_time FROM post_comments c JOIN users u ON u.id = c.author_id
      WHERE c.post_id = ${id} ${after === null ? sql`` : sql`AND (c.created_at, c.id) > (${after}::text::timestamptz, ${cursorId}::uuid)`} ORDER BY c.created_at, c.id LIMIT ${limit + 1}`;
    res.json(page(rows, limit));
  });
  router.post('/api/posts/:postId/comments', authenticate, async (req, res) => {
    const id = requiredUuid(req.params.postId, 'Post ID'); const input = parse(commentInput, req.body); const user = actor(req);
    const result = await sql.begin(async db => { const [initial] = await db<Row[]>`SELECT group_id FROM posts WHERE id = ${id}`; if (!initial) throw AppError.notFound('Post was not found.');
      await lockGroup(db, initial.group_id, 'Post was not found.'); const [p] = await db<Row[]>`SELECT * FROM posts WHERE id = ${id} FOR UPDATE`; if (!p) throw AppError.notFound('Post was not found.');
      await membership(db, p.group_id, user); const [c] = await db<Row[]>`INSERT INTO post_comments (post_id, author_id, body) VALUES (${id}, ${user}, ${input.body}) RETURNING id`;
      return { item: await comment(db, c!.id, user), group: p.group_id, author: p.author_id }; });
    emit(rooms(result.group, id, result.author), { resource: 'comment', action: 'created', id: result.item.id, post_id: id, group_id: result.group }); res.status(201).json(result.item);
  });
  router.patch('/api/comments/:commentId', authenticate, async (req, res) => {
    const id = requiredUuid(req.params.commentId, 'Comment ID'); const input = parse(commentInput, req.body); const user = actor(req);
    const result = await sql.begin(async db => { const [initial] = await db<Row[]>`SELECT p.group_id FROM post_comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ${id}`; if (!initial) throw AppError.notFound('Comment was not found.');
      await lockGroup(db, initial.group_id, 'Comment was not found.'); const [c] = await db<Row[]>`SELECT c.author_id, c.post_id, p.author_id post_author, p.group_id FROM post_comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ${id} FOR UPDATE OF p, c`; if (!c) throw AppError.notFound('Comment was not found.');
      if (c.author_id !== user) throw AppError.forbidden('Only the author can edit this comment.'); await membership(db, c.group_id, user);
      await db`UPDATE post_comments SET body = ${input.body} WHERE id = ${id}`; return { item: await comment(db, id, user), parent: c }; });
    emit(rooms(result.parent.group_id, result.parent.post_id, result.parent.post_author), { resource: 'comment', action: 'updated', id, post_id: result.parent.post_id, group_id: result.parent.group_id }); res.json(result.item);
  });
  router.delete('/api/comments/:commentId', authenticate, async (req, res) => {
    const id = requiredUuid(req.params.commentId, 'Comment ID'); const user = actor(req);
    const c = await sql.begin(async db => { const [initial] = await db<Row[]>`SELECT p.group_id FROM post_comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ${id}`; if (!initial) throw AppError.notFound('Comment was not found.');
      await lockGroup(db, initial.group_id, 'Comment was not found.'); const [row] = await db<Row[]>`SELECT c.author_id, c.post_id, p.author_id post_author, p.group_id FROM post_comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ${id} FOR UPDATE OF p, c`; if (!row) throw AppError.notFound('Comment was not found.');
      await canDelete(db, row.group_id, user, row.author_id); await db`DELETE FROM post_comments WHERE id = ${id}`; return row; });
    emit(rooms(c.group_id, c.post_id, c.post_author), { resource: 'comment', action: 'deleted', id, post_id: c.post_id, group_id: c.group_id }); res.status(204).send();
  });
  return router;
}
