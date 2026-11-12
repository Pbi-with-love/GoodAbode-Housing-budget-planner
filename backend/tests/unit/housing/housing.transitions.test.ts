import { vi } from 'vitest';
import type postgres from 'postgres';
import { AppError } from '../../../src/shared/errors.js';
import { HousingRepository } from '../../../src/modules/housing/housing.repository.js';

import express from 'express';
import request from 'supertest';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createAuthMiddleware, createOptionalAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { HousingController } from '../../../src/modules/housing/housing.controller.js';
import { createHousingRouter } from '../../../src/modules/housing/housing.routes.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';

vi.mock('../../../src/infrastructure/redis.js', () => ({
  redisClient: { get: vi.fn().mockResolvedValue(null), set: vi.fn().mockResolvedValue('OK'), del: vi.fn().mockResolvedValue(1) },
}));
const { redisClient } = await import('../../../src/infrastructure/redis.js');
const { HousingService } = await import('../../../src/modules/housing/housing.service.js');
const { DestinationService } = await import('../../../src/modules/destination/destination.service.js');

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
      return Promise.resolve(!text.includes('UPDATE') && (text.includes('FROM housing_images') || text.includes('FROM amenities')) ? [] : rows);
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
  it('publish also requires an image in the same UPDATE', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.transition('h1', ['draft', 'rented'], 'published');
    expect(calls[0]!.text).toMatch(/AND EXISTS \(SELECT 1 FROM housing_images WHERE housing_id = /);
    expect(calls[0]!.values.filter((v) => v === 'h1')).toHaveLength(2);
  });
  it('other actions do not check images', async () => {
    const { repo, calls } = makeRepo([baseRow]);
    await repo.transition('h1', ['published'], 'rented');
    await repo.transition('h1', ['draft'], 'archived');
    expect(calls[0]!.text).not.toContain('housing_images');
    expect(calls.find((c) => c.text.includes("archived") || c.values.includes('archived'))!.text).not.toContain('housing_images');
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
  const service = new HousingService(mockRepo as any, new DestinationService());
  const opt = (status = 'draft') => ({ id: 'opt-1', status, images: [] }) as any;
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
  it.each(['draft', 'rented'])('publish on %s with no images -> 409 listing_has_no_images', async (status) => {
    mockRepo.transition.mockResolvedValue(undefined);
    mockRepo.get.mockResolvedValue(opt(status));
    await expect(service.transition('opt-1', 'publish')).rejects.toMatchObject({
      statusCode: 409, code: 'listing_has_no_images', message: 'Add at least one image before publishing.',
    });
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

const option = {
  id: 'opt-1',
  location: { id: 'l', address: 'a', city: 'Tampere', postal_code: '1', country: 'FI', latitude: 61.5, longitude: 23.7 },
  name: 'x', rent: 850, utilities: 60, internet: 20, bedrooms: 1, bathrooms: 1, size_m2: 40,
  description: null, housing_type: 'private_apartment', images: [], amenities: [],
  status: 'published', owner: null,
};

function setup() {
  const authenticate = vi.fn(async (token: string) => {
    const u: Record<string, [string, string]> = {
      good: ['u1', 'tenant'], tenant: ['t1', 'tenant'], landlord: ['l1', 'landlord'], other: ['l2', 'landlord'], admin: ['a1', 'admin'],
    };
    if (u[token]) {
      return { id: u[token][0], name: 'n', email: 'e', role: u[token][1], created_at: new Date().toISOString() };
    }
    throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
  });
  const stubAuth = { authenticate } as never;
  const amountFor = vi.fn().mockResolvedValue(1000);
  const service = {
    list: vi.fn().mockResolvedValue([option]),
    create: vi.fn().mockResolvedValue(option),
    update: vi.fn().mockResolvedValue(option),
    delete: vi.fn().mockResolvedValue(true),
    getVisible: vi.fn().mockResolvedValue(option),
    createListing: vi.fn().mockResolvedValue(option),
    patch: vi.fn().mockResolvedValue(option),
    transition: vi.fn().mockResolvedValue(option),
    search: vi.fn().mockResolvedValue({ items: [option], page: 1, page_size: 20, total: 1 }),
  };
  const housing = { get: vi.fn() };
  const controller = new HousingController(
    service as never,
    { amountFor } as never,
    new DestinationService(),
  );
  const app = express();
  app.use(express.json());
  app.use(createHousingRouter(controller, createAuthMiddleware(stubAuth), createOptionalAuthMiddleware(stubAuth), housing as never));
  app.use(errorHandler);
  return { app, authenticate, amountFor, service, housing };
}

const ID = '11111111-1111-4111-8111-111111111111';

describe.each(['publish', 'mark-rented', 'archive'] as const)('POST /api/listings/:id/%s', (action) => {
  const run = async (token: string | undefined, status: string, url = `/api/listings/${ID}/${action}`) => {
    const t = setup();
    t.housing.get.mockResolvedValue({ ...option, id: ID, owner: { id: 'l1' }, status });
    const req = request(t.app).post(url);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return { res: await req, ...t };
  };

  it('401 without token', async () => {
    const { res, service } = await run(undefined, 'draft');
    expect(res.status).toBe(401);
    expect(service.transition).not.toHaveBeenCalled();
  });
  it('403 for a tenant without loading the listing', async () => {
    const { res, service, housing } = await run('tenant', 'draft');
    expect(res.status).toBe(403);
    expect(housing.get).not.toHaveBeenCalled();
    expect(service.transition).not.toHaveBeenCalled();
  });
  it('403 for another landlord on a published listing', async () => {
    const { res, service } = await run('other', 'published');
    expect(res.status).toBe(403);
    expect(service.transition).not.toHaveBeenCalled();
  });
  it('404 for another landlord on a draft', async () => {
    const { res, service } = await run('other', 'draft');
    expect(res.status).toBe(404);
    expect(service.transition).not.toHaveBeenCalled();
  });
  it.each(['landlord', 'admin'])('%s gets the bare listing', async (token) => {
    const { res, service } = await run(token, 'draft');
    expect(res.status).toBe(200);
    expect(res.body.id).toBeDefined();
    expect(res.body.status).toBeDefined();
    expect(res.body.budget_status).toBeDefined();
    expect(res.body.options).toBeUndefined();
    expect(service.transition).toHaveBeenCalledWith(ID, action);
  });
  it('409 invalid_status_transition from the service', async () => {
    const t = setup();
    t.housing.get.mockResolvedValue({ ...option, id: ID, owner: { id: 'l1' }, status: 'archived' });
    t.service.transition.mockRejectedValue(AppError.conflict('Listing cannot go from archived to published.', 'invalid_status_transition'));
    const res = await request(t.app).post(`/api/listings/${ID}/${action}`).set('Authorization', 'Bearer landlord');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('invalid_status_transition');
  });
  it('400 for a bad id', async () => {
    const { res } = await run('landlord', 'draft', `/api/listings/not-a-uuid/${action}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Housing ID must be a valid UUID.');
  });
});
