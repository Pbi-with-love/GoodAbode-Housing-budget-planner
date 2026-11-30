import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import postgres from 'postgres';
import { MessagingRepository } from '../../src/modules/messaging/messaging.repository.js';
import { MessagingService } from '../../src/modules/messaging/messaging.service.js';

const url = process.env.MESSAGING_TEST_DATABASE_URL;
describe.skipIf(!url)('Private messaging against disposable PostgreSQL', () => {
  const schema = `messaging_test_${randomUUID().replaceAll('-', '')}`;
  const sql = postgres(url ?? 'postgres://unused', { max: 1, connection: { search_path: schema } });
  const repo = new MessagingRepository(sql);
  const service = new MessagingService(repo, {} as never);
  const a = randomUUID(), b = randomUUID(), outsider = randomUUID(), listing = randomUUID();
  let id = '';
  beforeAll(async () => {
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    await sql`CREATE TABLE users (id uuid PRIMARY KEY, name text, email text UNIQUE)`;
    await sql`CREATE TABLE housing_options (id uuid PRIMARY KEY, name text)`;
    const migration = await readFile(new URL('../../migrations/0008_private_messages.sql', import.meta.url), 'utf8');
    await sql.unsafe(migration); await sql.unsafe(migration);
    const visibility = await readFile(new URL('../../migrations/0009_message_inbox_visibility.sql', import.meta.url), 'utf8');
    await sql.unsafe(visibility); await sql.unsafe(visibility);
    await sql`INSERT INTO users VALUES (${a}, 'Tenant', 'tenant@example.com'), (${b}, 'Landlord', 'landlord@example.com'), (${outsider}, 'Other', 'other@example.com')`;
    await sql`INSERT INTO housing_options VALUES (${listing}, 'Test home')`;
    id = await repo.start(a, b);
  });
  afterAll(async () => { await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await sql.end(); });
  it('reuses a conversation independent of participant order', async () => {
    expect(await repo.start(b, a)).toBe(id);
  });
  it('persists a message once across retries and tracks unread messages', async () => {
    const client = randomUUID();
    const first = await repo.send(a, id, 'Hello landlord', client);
    const again = await repo.send(a, id, 'Hello landlord', client);
    expect(first!.id).toBe(again!.id);
    expect((await repo.list(b, 1, 20)).items[0]!.unread_count).toBe(1);
    expect(await repo.unreadCount(b)).toBe(1);
    expect(await repo.unreadCount(a)).toBe(0);
    expect(await repo.unreadCount(outsider)).toBe(0);
    expect(await repo.markRead(b, id, first!.id)).toBe(true);
    expect((await repo.list(b, 1, 20)).items[0]!.unread_count).toBe(0);
    expect(await repo.unreadCount(b)).toBe(0);
  });
  it('rejects outsiders for metadata, history, sending and read markers', async () => {
    expect(await repo.get(outsider, id)).toBeUndefined();
    expect(await repo.messages(outsider, id)).toBeUndefined();
    expect(await repo.send(outsider, id, 'Intrusion', randomUUID())).toBeUndefined();
    const message = await repo.send(a, id, 'Private', randomUUID());
    expect(await repo.markRead(outsider, id, message!.id)).toBe(false);
    expect((await repo.list(outsider, 1, 20)).items).toEqual([]);
  });
  it('pages older messages without gaps or duplicate IDs', async () => {
    for (let i = 0; i < 53; i++) await repo.send(a, id, `Message ${i}`, randomUUID());
    const newest = await service.messages(b, id, {});
    expect(newest.items).toHaveLength(50); expect(newest.has_more).toBe(true);
    const older = await service.messages(b, id, { before: newest.items[0]!.id });
    const all = [...older.items, ...newest.items];
    expect(all).toHaveLength(55); expect(new Set(all.map(m => m.id)).size).toBe(55);
  });
  it('hides only the caller inbox, preserves history and restores on a fresh message', async () => {
    const client = randomUUID();
    await repo.send(a, id, 'Before deletion', client);
    const before = await repo.messages(b, id);
    expect(await repo.hide(outsider, id)).toBe(false);
    expect(await repo.hide(b, id)).toBe(true);
    expect(await repo.list(b, 1, 20)).toMatchObject({ items: [], total: 0 });
    expect(await repo.unreadCount(b)).toBe(0);
    expect((await repo.list(a, 1, 20)).items).toHaveLength(1);
    expect(await repo.messages(b, id)).toEqual(before);
    expect(await repo.hide(a, id)).toBe(true);
    await repo.send(a, id, 'Before deletion', client);
    expect((await repo.list(b, 1, 20)).items).toHaveLength(0);
    await repo.send(a, id, 'New incoming message', randomUUID());
    expect((await repo.list(b, 1, 20)).items).toHaveLength(1);
    expect((await repo.list(a, 1, 20)).items).toHaveLength(1);
    expect(await repo.unreadCount(b)).toBe(1);
    expect(await repo.unreadCount(a)).toBe(0);
  });
  it('preserves listing context when the listing is deleted', async () => {
    const linked = await repo.start(a, b, { id: listing, name: 'Test home' });
    await repo.send(b, linked, 'About this home', randomUUID());
    await sql`DELETE FROM housing_options WHERE id = ${listing}`;
    expect(await repo.get(a, linked)).toMatchObject({ listing_id: null, listing_name: 'Test home' });
    expect(await repo.get(a, id)).toBeDefined();
  });
  it('enables row-level security on both tables', async () => {
    const rows = await sql<{ relrowsecurity: boolean }[]>`SELECT relrowsecurity FROM pg_class WHERE relnamespace = ${schema}::regnamespace AND relname IN ('private_messages', 'message_conversations')`;
    expect(rows).toHaveLength(2); expect(rows.every(r => r.relrowsecurity)).toBe(true);
  });
});
