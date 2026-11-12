import { vi } from 'vitest';
vi.mock('../../../src/infrastructure/redis.js', () => ({ redisClient: {} }));
import { HousingService } from '../../../src/modules/housing/housing.service.js';
import type postgres from 'postgres';
import { HousingRepository } from '../../../src/modules/housing/housing.repository.js';

const baseRow = {
  id: 'h1',
  location_id: 'l1',
  name: 'Studio',
  rent: '650.00',
  utilities: '0',
  internet: '0',
  bedrooms: 1,
  bathrooms: 1,
  size_m2: '30',
  description: null,
  housing_type: 'studio',
  address: 'Street 1',
  city: 'Tampere',
  postal_code: '33100',
  country: 'Finland',
  latitude: '61.5',
  longitude: '23.8',
  status: 'published',
  deposit: '650.00',
  available_from: '2027-01-01',
  published_at: new Date('2026-01-03T00:00:00Z'),
  created_at: new Date('2026-01-02T03:04:05Z'),
  updated_at: new Date('2026-01-02T03:04:05Z'),
  owner_id: 'u1',
  owner_name: 'Aino',
  owner_listing_count: 3,
};

function makeRepo(rows: object[]) {
  const queries: string[] = [];
  const calls: { text: string; values: unknown[] }[] = [];
  const sql: any = Object.assign(
    (strings: TemplateStringsArray | object, ...values: unknown[]) => {
      if (!Array.isArray(strings) || !('raw' in strings)) return { __set: strings };
      const text = (strings as TemplateStringsArray).join('?');
      queries.push(text);
      calls.push({ text, values });
      if (text.includes('COUNT(*)::int AS total')) return Promise.resolve([{ total: 7 }]);
      return Promise.resolve(text.includes('FROM housing_images') || text.includes('FROM amenities') ? [] : rows);
    },
    { array: (v: unknown[]) => v, begin: (fn: (tx: unknown) => unknown) => fn(sql) },
  );
  return { repo: new HousingRepository(sql as unknown as postgres.Sql), queries, calls };
}

describe('HousingRepository.listByOwner', () => {
  it('pages one owner newest first', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    const result = await repo.listByOwner('u1', { page: 2, page_size: 10 });
    const q = calls.find((c) => c.text.includes('FROM housing_options') && c.text.includes('LIMIT'))!;
    expect(q.text).toContain('h.owner_id =');
    expect(q.text.replace(/\s+/g, ' ')).toContain('ORDER BY h.created_at DESC, h.id');
    expect(q.values).toEqual(expect.arrayContaining(['u1', 10, 10]));
    expect(q.text).not.toContain('h.status =');
    expect(result.total).toBe(7);
    expect(result.items[0]).toEqual((await repo.list())[0]);
  });

  it('filters by status in both queries', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listByOwner('u1', { page: 1, page_size: 20, status: 'draft' });
    expect(calls.filter((c) => c.text.includes('owner_id =')).length).toBeGreaterThanOrEqual(2);
    expect(calls.filter((c) => c.text.includes('status =') && c.values.includes('draft')).length).toBe(2);
  });

  it('does not select private user columns', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.listByOwner('u1', { page: 1, page_size: 20 });
    const q = calls.find((c) => c.text.includes('LIMIT'))!;
    expect(q.text).not.toMatch(/\b(email|password_hash|phone|avatar_key|role)\b/);
  });

  it('service wraps the result in a page envelope', async () => {
    const repo = { listByOwner: vi.fn().mockResolvedValue({ items: [], total: 3 }) };
    const out = await new HousingService(repo as never).listByOwner('u1', { page: 2, page_size: 5, status: 'rented' });
    expect(out).toEqual({ items: [], page: 2, page_size: 5, total: 3 });
    expect(repo.listByOwner).toHaveBeenCalledWith('u1', { page: 2, page_size: 5, status: 'rented' });
  });
});
