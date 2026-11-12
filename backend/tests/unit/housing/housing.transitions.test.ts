import { vi } from 'vitest';
import type postgres from 'postgres';
import { AppError } from '../../../src/shared/errors.js';
import { HousingRepository } from '../../../src/modules/housing/housing.repository.js';

vi.mock('../../../src/infrastructure/redis.js', () => ({
  redisClient: { get: vi.fn().mockResolvedValue(null), set: vi.fn().mockResolvedValue('OK'), del: vi.fn().mockResolvedValue(1) },
}));
const { redisClient } = await import('../../../src/infrastructure/redis.js');
const { HousingService } = await import('../../../src/modules/housing/housing.service.js');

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
      if (text.includes('COUNT(*)') && !text.includes('JOIN locations')) return Promise.resolve([{ total: 7 }]);
      return Promise.resolve(text.includes('FROM housing_images') || text.includes('FROM amenities') ? [] : rows);
    },
    { array: (v: unknown[]) => v, begin: (fn: (tx: unknown) => unknown) => fn(sql) },
  );
  return { repo: new HousingRepository(sql as unknown as postgres.Sql), queries, calls };
}


describe('HousingRepository.transition', () => {
  it('publish sets published_at and checks the from-statuses in SQL', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    const result = await repo.transition('h1', ['draft', 'rented'], 'published');
    const { text, values } = calls[0]!;
    expect(text).toMatch(/UPDATE housing_options/);
    expect(text).toContain('published_at = NOW()');
    expect(text).toContain('updated_at = NOW()');
    expect(text).toContain('status = ANY(');
    expect(values).toContain('published');
    expect(values).toContain('h1');
    expect(values).toContainEqual(['draft', 'rented']);
    expect(result?.id).toBe('h1');
  });
  it('mark-rented leaves published_at alone', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.transition('h1', ['published'], 'rented');
    expect(calls[0]!.text).not.toContain('published_at');
  });
  it('returns undefined and loads nothing when no row matches', async () => {
    const { repo, queries } = makeRepo([]);
    expect(await repo.transition('h1', ['published'], 'rented')).toBeUndefined();
    expect(queries).toHaveLength(1);
  });
});

describe('HousingService.transition', () => {
  const mockRepo = { transition: vi.fn(), get: vi.fn() };
  const service = new HousingService(mockRepo as any);
  const opt = (status = 'draft') => ({ id: 'opt-1', status }) as any;
  beforeEach(() => { vi.clearAllMocks(); });

  it.each([
    ['publish', ['draft', 'rented'], 'published'],
    ['mark-rented', ['published'], 'rented'],
    ['archive', ['draft', 'published', 'rented'], 'archived'],
  ] as const)('%s calls the repository with the table and invalidates housing:<id>', async (action, from, to) => {
    mockRepo.transition.mockResolvedValue(opt());
    expect(await service.transition('opt-1', action)).toEqual(opt());
    expect(mockRepo.transition).toHaveBeenCalledWith('opt-1', from, to);
    expect(redisClient.del).toHaveBeenCalledWith('housing:opt-1');
  });
  it('still succeeds when redis del rejects', async () => {
    mockRepo.transition.mockResolvedValue(opt());
    vi.mocked(redisClient.del).mockRejectedValueOnce(new Error('down'));
    await expect(service.transition('opt-1', 'publish')).resolves.toBeDefined();
  });
  it.each([
    ['archived', 'publish'], ['archived', 'mark-rented'], ['archived', 'archive'],
    ['published', 'publish'], ['draft', 'mark-rented'], ['rented', 'mark-rented'],
  ] as const)('%s x %s -> 409 invalid_status_transition', async (status, action) => {
    mockRepo.transition.mockResolvedValue(undefined);
    mockRepo.get.mockResolvedValue(opt(status));
    await expect(service.transition('opt-1', action)).rejects.toMatchObject({ statusCode: 409, code: 'invalid_status_transition' });
    expect(redisClient.del).not.toHaveBeenCalled();
  });
  it('names the statuses in the 409 message', async () => {
    mockRepo.transition.mockResolvedValue(undefined);
    mockRepo.get.mockResolvedValue(opt('archived'));
    await expect(service.transition('opt-1', 'publish')).rejects.toMatchObject({ message: 'Listing cannot go from archived to published.' });
  });
  it('404 when the listing is gone', async () => {
    mockRepo.transition.mockResolvedValue(undefined);
    mockRepo.get.mockResolvedValue(undefined);
    await expect(service.transition('opt-1', 'publish')).rejects.toMatchObject({ statusCode: 404, code: 'not_found', message: 'Housing option was not found.' });
  });
});
