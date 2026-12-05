import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import express from 'express';
import request from 'supertest';
import postgres from 'postgres';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { MessagingRepository } from '../../src/modules/messaging/messaging.repository.js';
import { UserController } from '../../src/modules/user/user.controller.js';
import { UserRepository } from '../../src/modules/user/user.repository.js';
import { createUserRouter } from '../../src/modules/user/user.routes.js';
import { UserService } from '../../src/modules/user/user.service.js';

const url = process.env.LISTING_STATS_TEST_DATABASE_URL;
describe.skipIf(!url)('Listing stats against disposable PostgreSQL', () => {
  const schema = `listing_stats_test_${randomUUID().replaceAll('-', '')}`;
  const sql = postgres(url ?? 'postgres://unused', { max: 1, connection: { search_path: schema } });
  const messaging = new MessagingRepository(sql);
  const landlord = randomUUID(), other = randomUUID(), admin = randomUUID(), tenant = randomUUID(), tenant2 = randomUUID();
  const published = randomUUID(), draft = randomUUID(), rented = randomUUID(), archived = randomUUID(), foreign = randomUUID(), adminOwn = randomUUID();

  const authenticate = (req: any, _res: any, next: any) => {
    const [id, role] = req.headers.authorization.replace('Bearer ', '').split(':');
    req.user = { id, role };
    next();
  };
  const app = express();
  const service = new UserService(new UserRepository(sql, {} as never), {} as never, {} as never);
  app.use(createUserRouter(new UserController(service), authenticate as never, authenticate as never));
  app.use(errorHandler);
  const get = (id: string, role = 'landlord') => request(app).get('/api/me/listings/stats').set('Authorization', `Bearer ${id}:${role}`);
  const statsOf = async (listing: string) => (await get(landlord).expect(200)).body.items.find((i: any) => i.listing_id === listing);
  const enquire = async (from: string, to: string, listing: string) =>
    (await messaging.startDetailed(from, to, { id: listing, name: 'Home' })).id;
  const say = async (from: string, conversation: string) => (await messaging.send(from, conversation, 'Hi', randomUUID()))!;

  beforeAll(async () => {
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    await sql`CREATE TABLE users (id uuid PRIMARY KEY, name text)`;
    await sql`CREATE TABLE housing_options (id uuid PRIMARY KEY, name text, owner_id uuid, status text, created_at timestamptz NOT NULL DEFAULT clock_timestamp())`;
    await sql`CREATE TABLE saved_housings (id uuid PRIMARY KEY, user_id uuid, housing_id uuid, UNIQUE (user_id, housing_id))`;
    for (const file of ['0008_private_messages.sql', '0009_message_inbox_visibility.sql']) {
      await sql.unsafe(await readFile(new URL(`../../migrations/${file}`, import.meta.url), 'utf8'));
    }
    for (const user of [landlord, other, admin, tenant, tenant2]) await sql`INSERT INTO users VALUES (${user}, 'User')`;
    for (const [id, owner, status] of [[published, landlord, 'published'], [draft, landlord, 'draft'], [rented, landlord, 'rented'],
      [archived, landlord, 'archived'], [foreign, other, 'published'], [adminOwn, admin, 'published']] as const) {
      await sql`INSERT INTO housing_options (id, name, owner_id, status) VALUES (${id}, 'Home', ${owner}, ${status})`;
    }
  });
  afterAll(async () => { await sql.unsafe('SET client_min_messages = warning'); await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await sql.end(); });
  beforeEach(async () => { await sql`DELETE FROM saved_housings`; await sql`DELETE FROM message_conversations`; });

  it('lists every own listing in every status with zeros', async () => {
    const res = await get(landlord).expect(200);
    expect(res.body).toEqual({ items: [archived, rented, draft, published].map(listing_id => ({ listing_id, saves: 0, enquiries: 0, unread_enquiries: 0 })) });
  });

  it('returns an empty list to a landlord without listings', async () => {
    expect((await get(tenant).expect(200)).body).toEqual({ items: [] });
  });

  it('counts saves per listing, unmultiplied by enquiries', async () => {
    for (const [user, listing] of [[tenant, published], [tenant2, published], [other, published], [tenant, draft], [tenant, foreign]] as const) {
      await sql`INSERT INTO saved_housings VALUES (${randomUUID()}, ${user}, ${listing})`;
    }
    const first = await enquire(tenant, landlord, published);
    await say(tenant, first); await say(tenant, first);
    await enquire(tenant2, landlord, published);
    expect(await statsOf(published)).toEqual({ listing_id: published, saves: 3, enquiries: 2, unread_enquiries: 1 });
    expect(await statsOf(draft)).toEqual({ listing_id: draft, saves: 1, enquiries: 0, unread_enquiries: 0 });
  });

  it('ignores other landlords listings, direct chats, other participants and hidden conversations', async () => {
    await say(tenant, await enquire(tenant, other, foreign));
    await say(tenant, (await messaging.startDetailed(tenant, landlord)).id);
    // A conversation about my listing that I am not part of (e.g. left over from a previous owner).
    await say(tenant, await enquire(tenant, other, published));
    const hidden = await enquire(tenant2, landlord, published);
    await say(tenant2, hidden);
    await messaging.hide(landlord, hidden);
    const kept = await enquire(tenant, landlord, published);
    await messaging.hide(tenant, kept); // hidden by the tenant only: still the landlord's enquiry
    const res = await get(landlord).expect(200);
    expect(res.body.items.map((i: any) => i.listing_id)).not.toContain(foreign);
    expect(await statsOf(published)).toEqual({ listing_id: published, saves: 0, enquiries: 1, unread_enquiries: 0 });
  });

  // UUID order decides whether the landlord is participant_one or participant_two; random ids cover both over runs,
  // so pin both sides explicitly.
  it.each(['00000000-0000-4000-8000-000000000000', 'ffffffff-ffff-4fff-bfff-ffffffffffff'])(
    'counts unread only from the other side after the read marker (tenant %s)', async (sender) => {
      await sql`INSERT INTO users VALUES (${sender}, 'Edge') ON CONFLICT DO NOTHING`;
      const id = await enquire(sender, landlord, published);
      await say(landlord, id);
      expect(await statsOf(published)).toMatchObject({ enquiries: 1, unread_enquiries: 0 });
      const first = await say(sender, id);
      expect(await statsOf(published)).toMatchObject({ unread_enquiries: 1 });
      await messaging.markRead(sender, id, first.id); // the tenant's marker must not clear the landlord's unread
      expect(await statsOf(published)).toMatchObject({ unread_enquiries: 1 });
      await messaging.markRead(landlord, id, first.id);
      expect(await statsOf(published)).toMatchObject({ enquiries: 1, unread_enquiries: 0 });
      await say(landlord, id);
      expect(await statsOf(published)).toMatchObject({ unread_enquiries: 0 });
      await say(sender, id);
      expect(await statsOf(published)).toMatchObject({ unread_enquiries: 1 });
    });

  it('gives an admin only their own listings', async () => {
    await sql`INSERT INTO saved_housings VALUES (${randomUUID()}, ${tenant}, ${adminOwn})`;
    expect((await get(admin, 'admin').expect(200)).body).toEqual({ items: [{ listing_id: adminOwn, saves: 1, enquiries: 0, unread_enquiries: 0 }] });
  });

  it('refuses tenants', async () => {
    await get(tenant, 'tenant').expect(403);
  });

  it('prints an example response', async () => {
    await sql`INSERT INTO saved_housings VALUES (${randomUUID()}, ${tenant}, ${published})`;
    await say(tenant, await enquire(tenant, landlord, published));
    if (process.env.PRINT_EXAMPLE) process.stdout.write(`${JSON.stringify((await get(landlord)).body)}\n`);
  });
});
