import { vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import postgres from 'postgres';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { createAuthMiddleware, createOptionalAuthMiddleware } from '../../src/middleware/authenticate.js';
import { HousingController } from '../../src/modules/housing/housing.controller.js';
import { HousingRepository } from '../../src/modules/housing/housing.repository.js';
import { createHousingRouter } from '../../src/modules/housing/housing.routes.js';
import { HousingService } from '../../src/modules/housing/housing.service.js';

// The service module pulls in Redis, and with it the required env.
vi.mock('../../src/infrastructure/redis.js', () => ({ redisClient: {} }));

const url = process.env.LISTINGS_BROWSE_TEST_DATABASE_URL;
describe.skipIf(!url)('Listing browse against disposable PostgreSQL', () => {
  const schema = `listings_browse_test_${randomUUID().replaceAll('-', '')}`;
  // prepare: false matches src/infrastructure/database.ts.
  const sql = postgres(url ?? 'postgres://unused', { max: 2, prepare: false, connection: { search_path: schema, client_min_messages: 'warning' } });
  const landlord = randomUUID();

  const auth = {
    authenticate: async (role: string) => ({ id: role === 'landlord' ? landlord : randomUUID(), name: 'n', email: 'e', role, created_at: new Date().toISOString() }),
  } as never;
  const repository = new HousingRepository(sql, { publicUrl: (key: string) => `/media/${key}` });
  const service = new HousingService(repository, {} as never, {} as never, {} as never);
  const app = express();
  app.use(createHousingRouter(
    new HousingController(service, { amountFor: async () => 1000 } as never),
    createAuthMiddleware(auth), createOptionalAuthMiddleware(auth), service,
  ));
  app.use(errorHandler);

  interface Seed { id: string; status: string; rent: number; size: number; type: string; from: string | null; published: string | null; created: string; owner: string | null }
  const seeds: Seed[] = [];
  const PRICES = [700, 850, 850, 990.5, 1200];
  const SIZES = [20, 32.5, 32.5, 54, 80];
  const TYPES = ['studio', 'private_apartment', 'shared_apartment', 'family_apartment'];
  // Groups of equal times, plus times that differ only in microseconds.
  const TIMES = ['2026-11-01T10:00:00.000001Z', '2026-11-01T10:00:00.000002Z', '2026-11-02T10:00:00.000000Z', '2026-11-03T10:00:00.123456Z'];

  async function insert(seed: Seed) {
    const location = randomUUID();
    await sql`INSERT INTO locations VALUES (${location}, 'Street 1', 'Tampere', '33100', 'FI', 61.5, 23.7)`;
    await sql`INSERT INTO housing_options (id, location_id, name, rent, utilities, internet, bedrooms, bathrooms, size_m2, housing_type, owner_id, status, available_from, published_at, created_at, updated_at)
      VALUES (${seed.id}, ${location}, 'Home', ${seed.rent}, 50, 10, 1, 1, ${seed.size}, ${seed.type}, ${seed.owner}, ${seed.status},
        ${seed.from}::text::date, ${seed.published}::text::timestamptz, ${seed.created}::text::timestamptz, now())`;
  }
  const make = (i: number, over: Partial<Seed> = {}): Seed => ({
    id: randomUUID(), status: 'published', rent: PRICES[i % 5]!, size: SIZES[(i + 2) % 5]!, type: TYPES[i % 4]!,
    from: i % 3 === 0 ? null : i % 3 === 1 ? '2026-01-01' : '2027-06-01',
    published: TIMES[i % 4]!, created: '2026-01-01T00:00:00Z', owner: landlord, ...over,
  });

  beforeAll(async () => {
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    await sql`CREATE TABLE users (id uuid PRIMARY KEY, name text NOT NULL)`;
    await sql`CREATE TABLE locations (id uuid PRIMARY KEY, address text, city text, postal_code text, country text, latitude numeric, longitude numeric)`;
    await sql`CREATE TABLE housing_options (id uuid PRIMARY KEY, location_id uuid REFERENCES locations, name text, rent numeric, utilities numeric, internet numeric,
      bedrooms int, bathrooms int, size_m2 numeric, description text, housing_type text, owner_id uuid REFERENCES users, status text, deposit numeric,
      available_from date, published_at timestamptz, created_at timestamptz, updated_at timestamptz)`;
    await sql`CREATE TABLE housing_images (id uuid PRIMARY KEY, housing_id uuid, storage_key text, width int, height int, display_order int)`;
    await sql`CREATE TABLE amenities (id uuid PRIMARY KEY, key text, name text, category text, icon text)`;
    await sql`CREATE TABLE housing_amenities (housing_id uuid, amenity_id uuid)`;
    await sql`INSERT INTO users VALUES (${landlord}, 'Maria')`;
    for (let i = 0; i < 28; i++) seeds.push(make(i));
    seeds.push(make(28, { owner: null }));
    // published_at missing: newest falls back to created_at.
    seeds.push(make(29, { published: null, created: '2026-11-02T10:00:00.000000Z' }));
    for (const status of ['draft', 'rented', 'archived']) for (let i = 0; i < 3; i++) seeds.push(make(i, { status }));
    for (const seed of seeds) await insert(seed);
  });
  afterAll(async () => { await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await sql.end(); });

  const published = () => seeds.filter((s) => s.status === 'published');
  // Fixed-width microsecond strings compare correctly as text.
  const micro = (t: string) => (t.includes('.') ? t : t.replace('Z', '.000000Z'));
  const keys: Record<string, [(s: Seed) => number | string, 1 | -1]> = {
    newest: [(s) => micro(s.published ?? s.created), -1],
    price_asc: [(s) => s.rent + 60, 1],
    price_desc: [(s) => s.rent + 60, -1],
    size_desc: [(s) => s.size, -1],
  };
  const expected = (sort: string, list = published()) => {
    const [key, dir] = keys[sort]!;
    return [...list]
      .sort((a, b) => dir * (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.id < b.id ? -1 : 1))
      .map((s) => s.id);
  };

  async function page(query: Record<string, string>, token?: string) {
    const req = request(app).get('/api/listings/browse').query(query);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return (await req.expect(200)).body;
  }
  async function walk(query: Record<string, string>, token?: string, cursor: string | null = null) {
    const items: any[] = [];
    const totals = new Set<number>();
    do {
      const body = await page({ limit: '7', ...query, ...(cursor ? { cursor } : {}) }, token);
      expect(body.items.length).toBeLessThanOrEqual(Number(query.limit ?? 7));
      items.push(...body.items);
      totals.add(body.total);
      cursor = body.next_cursor;
      expect(items.length).toBeLessThanOrEqual(100); // a cursor that never ends
    } while (cursor);
    return { items, ids: items.map((i) => i.id), totals: [...totals] };
  }

  it.each(Object.keys(keys))('walks every published listing once, in order, for %s', async (sort) => {
    for (const limit of ['7', '1']) {
      const all = await walk({ sort, limit });
      expect(all.ids).toEqual(expected(sort));
      expect(all.totals).toEqual([30]);
    }
  });

  it('ends with a null cursor when the last batch is exactly full', async () => {
    expect((await page({ limit: '30' })).next_cursor).toBeNull();
    expect((await page({ limit: '29' })).next_cursor).toEqual(expect.any(String));
  });

  it.each([undefined, 'tenant', 'landlord', 'admin'])('shows only published listings to role %s', async (role) => {
    const all = await walk({}, role);
    expect(all.ids.sort()).toEqual(published().map((s) => s.id).sort());
    expect(new Set(all.items.map((i) => i.status))).toEqual(new Set(['published']));
    expect(all.items[0].budget_status).not.toBe(role ? 'no_budget' : 'within');
  });

  it('returns the /api/listings item shape, with owner null when unlinked', async () => {
    const mine = (await walk({})).items;
    expect(mine.find((i) => i.id === seeds[28]!.id).owner).toBeNull();
    const search = (await request(app).get('/api/listings?page_size=100').expect(200)).body.items;
    for (const item of mine) expect(item).toEqual(search.find((s: any) => s.id === item.id));
  });

  it('combines filters with the cursor and the total', async () => {
    const match = published().filter((s) => ['studio', 'shared_apartment'].includes(s.type) && (s.from === null || s.from <= '2026-12-05'));
    expect(match.length).toBeGreaterThan(7);
    const all = await walk({ sort: 'price_desc', housing_type: 'studio,shared_apartment', available_by: '2026-12-05' });
    expect(all.ids).toEqual(expected('price_desc', match));
    expect(all.totals).toEqual([match.length]);
  });

  it('applies within_budget as total below the budget', async () => {
    const match = published().filter((s) => s.rent + 60 < 1000);
    const all = await walk({ sort: 'price_asc', within_budget: 'true' }, 'tenant');
    expect(all.ids).toEqual(expected('price_asc', match));
    expect(all.totals).toEqual([match.length]);
  });

  it('skips and repeats nothing when a listing is published mid-walk', async () => {
    const before = expected('newest');
    const first = await page({ limit: '7' });
    const late = make(1, { published: '2026-12-01T00:00:00.000000Z' });
    await insert(late);
    try {
      const rest = await walk({}, undefined, first.next_cursor);
      expect([...first.items.map((i: any) => i.id), ...rest.ids]).toEqual(before);
      expect(rest.totals).toEqual([31]);
    } finally {
      await sql`DELETE FROM housing_options WHERE id = ${late.id}`;
    }
  });

  it('skips nothing when an already seen listing is rented mid-walk', async () => {
    const before = expected('price_asc');
    const first = await page({ sort: 'price_asc', limit: '7' });
    await sql`UPDATE housing_options SET status = 'rented' WHERE id = ${before[0]!}`;
    try {
      const rest = await walk({ sort: 'price_asc' }, undefined, first.next_cursor);
      expect(rest.ids).toEqual(before.slice(7));
    } finally {
      await sql`UPDATE housing_options SET status = 'published' WHERE id = ${before[0]!}`;
    }
  });

  it('prints an example response', async () => {
    const body = await page({ sort: 'price_asc', limit: '1' });
    expect(body.items).toHaveLength(1);
    if (process.env.PRINT_EXAMPLE) process.stdout.write(`${JSON.stringify(body)}\n`);
  });
});
