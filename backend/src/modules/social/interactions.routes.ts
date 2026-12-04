import { randomUUID } from 'node:crypto';
import { Router, type Request, type RequestHandler } from 'express';
import type postgres from 'postgres';
import { z } from 'zod';
import { multipartBody, readFormFile } from '../../middleware/upload.js';
import { AppError } from '../../shared/errors.js';
import { requiredUuid } from '../../shared/query.js';
import { toListingImage, type ImageRecord } from '../housing/housing.model.js';
import { processImage, saveVariants, type StorageDriver } from '../media/index.js';
import type { SocialPublish } from './events.js';
import { MAX_IMAGES_PER_POST, REACTION_KEYS, removePostImageFiles } from './post-media.js';
import { actor, comment, lockGroup, membership, post, rooms, type Db, type Row } from './posts.routes.js';

const reactionInput = z.object({ reaction: z.enum(REACTION_KEYS) }).strict();
const orderInput = z.object({ image_ids: z.array(z.string().uuid()).max(MAX_IMAGES_PER_POST) }).strict();
const postId = (req: Request) => requiredUuid(req.params.postId, 'Post ID');
const commentId = (req: Request) => requiredUuid(req.params.commentId, 'Comment ID');
const noPost = () => AppError.notFound('Post was not found.');
const noComment = () => AppError.notFound('Comment was not found.');

/** KEY SHARE on the viewer's membership; false when they are not a member. */
async function holdMembership(db: Db, group: string | null, user: string) {
  if (!group) return true;
  const rows = await db`SELECT 1 FROM group_members WHERE group_id = ${group} AND user_id = ${user} FOR KEY SHARE`;
  return rows.length > 0;
}
// Membership is locked before the content: a group delete cascades in that order, so the reverse would deadlock.
async function holdPost(db: Db, id: string, user: string) {
  const [initial] = await db<Row[]>`SELECT group_id FROM posts WHERE id = ${id}`; if (!initial) throw noPost();
  const member = await holdMembership(db, initial.group_id, user);
  const [p] = await db<Row[]>`SELECT group_id, author_id FROM posts WHERE id = ${id} FOR KEY SHARE`; if (!p) throw noPost();
  return { group: p.group_id as string | null, member };
}
async function holdComment(db: Db, id: string, user: string) {
  const [initial] = await db<Row[]>`SELECT c.post_id, p.group_id FROM post_comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ${id}`; if (!initial) throw noComment();
  const member = await holdMembership(db, initial.group_id, user);
  // Post before comment, matching the comment and post delete paths.
  await db`SELECT 1 FROM posts WHERE id = ${initial.post_id} FOR KEY SHARE`;
  if (!(await db`SELECT 1 FROM post_comments WHERE id = ${id} FOR KEY SHARE`).length) throw noComment();
  return { post: initial.post_id as string, group: initial.group_id as string | null, member };
}
/** Only the author, who must still belong to a group post's group. */
async function requireImageEditor(db: Db, p: Row, user: string) {
  if (p.author_id !== user) throw AppError.forbidden('Only the author can change post images.');
  await membership(db, p.group_id, user);
}
/** Same lock order as PATCH and delete: group, then post. */
async function lockForImages(db: Db, id: string, user: string) {
  const [initial] = await db<Row[]>`SELECT group_id FROM posts WHERE id = ${id}`; if (!initial) throw noPost();
  await lockGroup(db, initial.group_id, 'Post was not found.');
  const [p] = await db<Row[]>`SELECT group_id, author_id FROM posts WHERE id = ${id} FOR UPDATE`; if (!p) throw noPost();
  await requireImageEditor(db, p, user);
  return { group: p.group_id as string | null, author: p.author_id as string };
}

export function createInteractionsRouter(sql: postgres.Sql, authenticate: RequestHandler, publish: SocialPublish, storage: StorageDriver): Router {
  const router = Router();
  // Notifications are best-effort hints; a transport failure cannot undo a commit.
  const emit: SocialPublish = (targets, event) => { try { publish(targets, event); } catch { /* committed write remains successful */ } };
  const likeChanged = (id: string, group: string | null) => emit([`post:${id}`], { resource: 'post', action: 'updated', id, group_id: group });
  const reactionChanged = (id: string, parent: string, group: string | null) => emit([`post:${parent}`], { resource: 'comment', action: 'updated', id, post_id: parent, group_id: group });
  const imagesChanged = (id: string, p: { group: string | null; author: string }) => emit(rooms(p.group, id, p.author), { resource: 'post', action: 'updated', id, group_id: p.group });

  router.put('/api/posts/:postId/like', authenticate, async (req, res) => {
    const id = postId(req), user = actor(req);
    const result = await sql.begin(async db => {
      const p = await holdPost(db, id, user);
      if (!p.member) throw AppError.forbidden('Group membership is required.');
      const added = await db`INSERT INTO post_likes (post_id, user_id) VALUES (${id}, ${user}) ON CONFLICT DO NOTHING RETURNING 1`;
      return { item: await post(db, storage, id, user), group: p.group, changed: added.length > 0 };
    });
    if (result.changed) likeChanged(id, result.group);
    res.json(result.item);
  });
  router.delete('/api/posts/:postId/like', authenticate, async (req, res) => {
    const id = postId(req), user = actor(req);
    const result = await sql.begin(async db => {
      const p = await holdPost(db, id, user);
      const removed = await db`DELETE FROM post_likes WHERE post_id = ${id} AND user_id = ${user} RETURNING 1`;
      return { group: p.group, changed: removed.length > 0 };
    });
    if (result.changed) likeChanged(id, result.group);
    res.status(204).send();
  });

  router.put('/api/comments/:commentId/reaction', authenticate, async (req, res) => {
    const id = commentId(req), user = actor(req), input = reactionInput.safeParse(req.body);
    if (!input.success) throw AppError.badRequest('Invalid request body.');
    const result = await sql.begin(async db => {
      const c = await holdComment(db, id, user);
      if (!c.member) throw AppError.forbidden('Group membership is required.');
      const written = await db`INSERT INTO comment_reactions (comment_id, user_id, reaction) VALUES (${id}, ${user}, ${input.data.reaction})
        ON CONFLICT (comment_id, user_id) DO UPDATE SET reaction = EXCLUDED.reaction
        WHERE comment_reactions.reaction IS DISTINCT FROM EXCLUDED.reaction RETURNING 1`;
      return { item: await comment(db, id, user), parent: c, changed: written.length > 0 };
    });
    if (result.changed) reactionChanged(id, result.parent.post, result.parent.group);
    res.json(result.item);
  });
  router.delete('/api/comments/:commentId/reaction', authenticate, async (req, res) => {
    const id = commentId(req), user = actor(req);
    const result = await sql.begin(async db => {
      const c = await holdComment(db, id, user);
      const removed = await db`DELETE FROM comment_reactions WHERE comment_id = ${id} AND user_id = ${user} RETURNING 1`;
      return { parent: c, changed: removed.length > 0 };
    });
    if (result.changed) reactionChanged(id, result.parent.post, result.parent.group);
    res.status(204).send();
  });

  // Cheap rejection before the body is read, so only an author can make us buffer 10 MB.
  const imageEditor: RequestHandler = async (req, _res, next) => {
    const id = postId(req);
    const [p] = await sql<Row[]>`SELECT group_id, author_id FROM posts WHERE id = ${id}`; if (!p) throw noPost();
    await requireImageEditor(sql, p, actor(req));
    next();
  };
  router.post('/api/posts/:postId/images', authenticate, imageEditor, multipartBody, async (req, res) => {
    const id = postId(req), user = actor(req);
    const file = await readFormFile(req, 'file');
    if (!file) throw AppError.badRequest('Upload an image in the "file" field.', 'image_file_required');
    const { width, height, variants } = await processImage(file);
    const imageId = randomUUID();
    const key = `posts/${id}/${imageId}`;
    let result;
    try {
      await saveVariants(storage, key, variants);
      const size = Object.values(variants).reduce((n, b) => n + b.length, 0);
      result = await sql.begin(async db => {
        const p = await lockForImages(db, id, user);
        const [c] = await db<Row[]>`SELECT count(*)::int n, COALESCE(max(display_order) + 1, 0)::int next FROM post_images WHERE post_id = ${id}`;
        if (c!.n >= MAX_IMAGES_PER_POST) throw AppError.conflict(`A post can have at most ${MAX_IMAGES_PER_POST} images.`, 'image_limit');
        await db`INSERT INTO post_images (id, post_id, storage_key, display_order, width, height, size_bytes)
          VALUES (${imageId}, ${id}, ${key}, ${c!.next}, ${width}, ${height}, ${size})`;
        return { post: p, image: toListingImage(storage, { id: imageId, storage_key: key, width, height, display_order: c!.next }) };
      });
    } catch (err) {
      await removePostImageFiles(storage, [key]);
      throw err;
    }
    imagesChanged(id, result.post);
    res.status(201).json(result.image);
  });
  router.delete('/api/posts/:postId/images/:imageId', authenticate, async (req, res) => {
    const id = postId(req), image = requiredUuid(req.params.imageId, 'Image ID'), user = actor(req);
    const result = await sql.begin(async db => {
      const p = await lockForImages(db, id, user);
      const [gone] = await db<Row[]>`DELETE FROM post_images WHERE id = ${image} AND post_id = ${id} RETURNING storage_key, display_order`;
      if (!gone) throw AppError.notFound('Image was not found.', 'image_not_found');
      await db`UPDATE post_images SET display_order = display_order - 1 WHERE post_id = ${id} AND display_order > ${gone.display_order}`;
      return { post: p, key: gone.storage_key as string };
    });
    await removePostImageFiles(storage, [result.key]);
    imagesChanged(id, result.post);
    res.status(204).send();
  });
  router.put('/api/posts/:postId/images/order', authenticate, async (req, res) => {
    const id = postId(req), user = actor(req), input = orderInput.safeParse(req.body);
    const invalid = () => AppError.badRequest('Image IDs must list every image of this post exactly once.', 'invalid_image_order');
    if (!input.success) throw invalid();
    const ids = input.data.image_ids;
    const result = await sql.begin(async db => {
      const p = await lockForImages(db, id, user);
      const current = new Set((await db<Row[]>`SELECT id FROM post_images WHERE post_id = ${id}`).map(r => r.id as string));
      if (ids.length !== current.size || new Set(ids).size !== ids.length || !ids.every(i => current.has(i))) throw invalid();
      const moved = await db`UPDATE post_images SET display_order = o.ord - 1
        FROM unnest(${db.array(ids)}::uuid[]) WITH ORDINALITY AS o(id, ord)
        WHERE post_images.id = o.id AND post_images.display_order <> o.ord - 1 RETURNING 1`;
      const rows = await db<ImageRecord[]>`SELECT id, storage_key, width, height, display_order FROM post_images WHERE post_id = ${id} ORDER BY display_order`;
      return { post: p, images: rows.map(r => toListingImage(storage, r)), changed: moved.length > 0 };
    });
    if (result.changed) imagesChanged(id, result.post);
    res.json(result.images);
  });
  return router;
}
