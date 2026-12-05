import { Router, type Request, type RequestHandler } from 'express';
import type postgres from 'postgres';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { AppError } from '../../shared/errors.js';
import { PageQuery, offsetOf } from '../../shared/pagination.js';
import { optionalTextQuery, requiredUuid } from '../../shared/query.js';
import type { StorageDriver } from '../media/index.js';
import type { SocialPublish } from './events.js';
import { removePostImageFiles } from './post-media.js';

const name = z.string().trim().min(1);
const createBody = z.object({ name, description: z.string().nullable().optional() }).strict();
const editBody = createBody.partial().refine(v => Object.keys(v).length > 0);
const roleBody = z.object({ role: z.enum(['admin', 'member']) }).strict();
const ownerBody = z.object({ user_id: z.string().uuid() }).strict();
function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw AppError.badRequest(result.error.errors[0]?.message ?? 'Invalid request.');
  return result.data;
}
const actor = (req: Request) => (req as AuthenticatedRequest).user.id;
const groupId = (req: Request) => requiredUuid(req.params.groupId, 'Group ID');
const missing = () => AppError.notFound('Group was not found.');
const noMember = () => AppError.notFound('Membership was not found.');
const forbidden = () => AppError.forbidden('You do not have permission to do this.');
type DB = postgres.Sql;

async function lock(db: DB, id: string) {
  const rows = await db`SELECT id FROM activity_groups WHERE id = ${id} FOR UPDATE`;
  if (!rows.length) throw missing();
}
async function membership(db: DB, id: string, user: string) {
  const rows = await db`SELECT group_id, user_id, role, joined_at FROM group_members WHERE group_id = ${id} AND user_id = ${user}`;
  return rows[0];
}
async function group(db: DB, id: string, user: string) {
  const rows = await db`SELECT g.*, (SELECT count(*)::int FROM group_members m WHERE m.group_id = g.id) AS member_count,
    (SELECT m.role FROM group_members m WHERE m.group_id = g.id AND m.user_id = ${user}) AS my_role
    FROM activity_groups g WHERE g.id = ${id}`;
  if (!rows.length) throw missing();
  return rows[0];
}

export function createGroupsRouter(sql: postgres.Sql, authenticate: RequestHandler, publish: SocialPublish, storage: StorageDriver): Router {
  const router = Router();
  // Default all reads, including authentication and lookup errors, to no-store.
  router.use(['/api/groups', '/api/me/groups'], (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') res.set('Cache-Control', 'private, no-store');
    next();
  });
  router.use(['/api/groups', '/api/me/groups'], authenticate);
  // Notifications are best-effort hints; a transport failure cannot undo a commit.
  const emit = (rooms: string[], event: Parameters<SocialPublish>[1]) => { try { publish([...new Set(rooms)], event); } catch { /* committed write remains successful */ } };
  const room = (id: string, users: string[]) => ['feed', `group:${id}`, ...users.map(u => `user:${u}`)];
  const transact = <T>(fn: (db: DB) => Promise<T>) => sql.begin(tx => fn(tx as unknown as DB)) as Promise<T>;

  async function list(req: Request, mine: boolean) {
    const user = actor(req), page = parse(PageQuery, req.query), q = optionalTextQuery(req.query.q, 'q');
    const pattern = q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : null;
    const rows = await sql`SELECT g.*, (SELECT count(*)::int FROM group_members m WHERE m.group_id = g.id) AS member_count,
      (SELECT m.role FROM group_members m WHERE m.group_id = g.id AND m.user_id = ${user}) AS my_role
      FROM activity_groups g WHERE (${pattern}::text IS NULL OR g.name ILIKE ${pattern} ESCAPE '\\')
      AND (${mine}::boolean = false OR EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g.id AND m.user_id = ${user}))
      ORDER BY g.created_at DESC, g.id DESC LIMIT ${page.page_size} OFFSET ${offsetOf(page)}`;
    const totals = await sql`SELECT count(*)::int AS total FROM activity_groups g
      WHERE (${pattern}::text IS NULL OR g.name ILIKE ${pattern} ESCAPE '\\')
      AND (${mine}::boolean = false OR EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g.id AND m.user_id = ${user}))`;
    return { items: rows, ...page, total: totals[0]!.total };
  }
  router.get('/api/groups', async (req, res) => { res.json(await list(req, false)); });
  router.get('/api/me/groups', async (req, res) => { res.json(await list(req, true)); });
  router.post('/api/groups', async (req, res) => {
    const body = parse(createBody, req.body), user = actor(req);
    const result = await transact(async db => {
      const rows = await db`INSERT INTO activity_groups (created_by, name, description) VALUES (${user}, ${body.name}, ${body.description ?? null}) RETURNING id`;
      return group(db, rows[0]!.id, user);
    });
    emit(room(result!.id, [user]), { resource: 'group', action: 'created', id: result!.id });
    res.status(201).json(result);
  });
  router.get('/api/groups/:groupId', async (req, res) => {
    const result = await group(sql, groupId(req), actor(req));
    // Express generates an ETag from the complete viewer-specific body and handles
    // If-None-Match after authentication and a fresh database read.
    res.vary('Authorization').set('Cache-Control', 'private, no-cache');
    res.json(result);
  });
  router.patch('/api/groups/:groupId', async (req, res) => {
    const id = groupId(req), user = actor(req), body = parse(editBody, req.body);
    const result = await transact(async db => {
      await lock(db, id);
      const m = await membership(db, id, user);
      if (!m || !['owner', 'admin'].includes(m.role)) throw forbidden();
      await db`UPDATE activity_groups SET name = CASE WHEN ${body.name !== undefined} THEN ${body.name ?? null} ELSE name END,
        description = CASE WHEN ${body.description !== undefined} THEN ${body.description ?? null} ELSE description END WHERE id = ${id}`;
      const members = await db`SELECT user_id FROM group_members WHERE group_id = ${id}`;
      return { value: await group(db, id, user), members: members.map(m => m.user_id as string) };
    });
    emit(room(id, result.members), { resource: 'group', action: 'updated', id }); res.json(result.value);
  });
  router.delete('/api/groups/:groupId', async (req, res) => {
    const id = groupId(req), user = actor(req);
    const { members, keys } = await transact(async db => {
      await lock(db, id);
      if ((await membership(db, id, user))?.role !== 'owner') throw forbidden();
      const rows = await db`SELECT user_id FROM group_members WHERE group_id = ${id}`;
      const images = await db`SELECT i.storage_key FROM post_images i JOIN posts p ON p.id = i.post_id WHERE p.group_id = ${id}`;
      await db`DELETE FROM activity_groups WHERE id = ${id}`;
      return { members: rows.map(r => r.user_id as string), keys: images.map(i => i.storage_key as string) };
    });
    await removePostImageFiles(storage, keys);
    emit(room(id, members), { resource: 'group', action: 'deleted', id }); res.status(204).send();
  });
  router.get('/api/groups/:groupId/members', async (req, res) => {
    const id = groupId(req), page = parse(PageQuery, req.query);
    await group(sql, id, actor(req));
    const items = await sql`SELECT m.user_id, u.name, m.role, m.joined_at FROM group_members m JOIN users u ON u.id = m.user_id
      WHERE m.group_id = ${id} ORDER BY m.joined_at ASC, m.user_id ASC LIMIT ${page.page_size} OFFSET ${offsetOf(page)}`;
    const total = await sql`SELECT count(*)::int AS total FROM group_members WHERE group_id = ${id}`;
    res.json({ items, ...page, total: total[0]!.total });
  });
  router.put('/api/groups/:groupId/members/me', async (req, res) => {
    const id = groupId(req), user = actor(req);
    const result = await transact(async db => {
      await lock(db, id);
      const existing = await membership(db, id, user);
      if (existing) return { member: existing, created: false };
      await db`INSERT INTO group_members (group_id, user_id, role) VALUES (${id}, ${user}, 'member')`;
      return { member: await membership(db, id, user), created: true };
    });
    if (result.created) emit(room(id, [user]), { resource: 'membership', action: 'created', id: user, group_id: id });
    res.status(result.created ? 201 : 200).json(result.member);
  });
  router.delete('/api/groups/:groupId/members/me', async (req, res) => {
    const id = groupId(req), user = actor(req);
    await transact(async db => {
      await lock(db, id);
      const m = await membership(db, id, user);
      if (!m) throw noMember();
      if (m.role === 'owner') throw AppError.conflict('Transfer ownership before leaving.');
      await db`DELETE FROM group_members WHERE group_id = ${id} AND user_id = ${user}`;
    });
    emit(room(id, [user]), { resource: 'membership', action: 'deleted', id: user, group_id: id }); res.status(204).send();
  });
  router.patch('/api/groups/:groupId/members/:userId', async (req, res) => {
    const id = groupId(req), user = actor(req), target = requiredUuid(req.params.userId, 'User ID'), body = parse(roleBody, req.body);
    const result = await transact(async db => {
      await lock(db, id);
      if ((await membership(db, id, user))?.role !== 'owner') throw forbidden();
      if (user === target) throw AppError.conflict('Use ownership transfer.');
      const m = await membership(db, id, target);
      if (!m) throw noMember();
      if (m.role !== body.role) await db`UPDATE group_members SET role = ${body.role} WHERE group_id = ${id} AND user_id = ${target}`;
      return { member: await membership(db, id, target), changed: m.role !== body.role };
    });
    if (result.changed) emit(room(id, [target]), { resource: 'membership', action: 'updated', id: target, group_id: id });
    res.json(result.member);
  });
  router.delete('/api/groups/:groupId/members/:userId', async (req, res) => {
    const id = groupId(req), user = actor(req), target = requiredUuid(req.params.userId, 'User ID');
    if (target === user) throw AppError.badRequest('Use the leave route.');
    await transact(async db => {
      await lock(db, id);
      const m = await membership(db, id, target);
      if (!m) throw noMember();
      const own = await membership(db, id, user);
      if (m.role === 'owner' || !(own?.role === 'owner' || (own?.role === 'admin' && m.role === 'member'))) throw forbidden();
      await db`DELETE FROM group_members WHERE group_id = ${id} AND user_id = ${target}`;
    });
    emit(room(id, [target]), { resource: 'membership', action: 'deleted', id: target, group_id: id }); res.status(204).send();
  });
  router.put('/api/groups/:groupId/owner', async (req, res) => {
    const id = groupId(req), user = actor(req), target = parse(ownerBody, req.body).user_id;
    const result = await transact(async db => {
      await lock(db, id);
      const m = await membership(db, id, target);
      if (!m) throw noMember();
      if (m.role === 'owner') return { value: await group(db, id, user), changed: false };
      if ((await membership(db, id, user))?.role !== 'owner') throw forbidden();
      await db`UPDATE group_members SET role = 'admin' WHERE group_id = ${id} AND user_id = ${user}`;
      await db`UPDATE group_members SET role = 'owner' WHERE group_id = ${id} AND user_id = ${target}`;
      return { value: await group(db, id, user), changed: true };
    });
    if (result.changed) emit(room(id, [user, target]), { resource: 'membership', action: 'updated', id: target, group_id: id });
    res.json(result.value);
  });
  return router;
}
