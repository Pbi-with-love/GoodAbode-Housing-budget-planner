import { vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { AppError } from '../../../src/shared/errors.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createAuthMiddleware, createOptionalAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { BROWSE_SORTS, decodeBrowseCursor, encodeBrowseCursor, parseBrowseQuery } from '../../../src/modules/housing/housing.browse.js';
import { HousingController } from '../../../src/modules/housing/housing.controller.js';
import { createHousingRouter } from '../../../src/modules/housing/housing.routes.js';
import { HousingService } from '../../../src/modules/housing/housing.service.js';
import { openApiDocument } from '../../../src/openapi.js';

// The service module pulls in Redis, and with it the required env.
vi.mock('../../../src/infrastructure/redis.js', () => ({ redisClient: {} }));

const ID = '11111111-1111-4111-8111-111111111111';
const TIME = '2026-12-01T10:11:12.123456Z';
const keyFor = (sort: string) => (sort === 'newest' ? TIME : '1115.50');
const raw = (value: unknown) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

const option = {
  id: ID,
  location: { id: 'l', address: 'a', city: 'Tampere', postal_code: '1', country: 'FI', latitude: 61.5, longitude: 23.7 },
  name: 'x', rent: 850, utilities: 60, internet: 20, bedrooms: 1, bathrooms: 1, size_m2: 40,
  description: null, housing_type: 'studio', images: [], amenities: [], status: 'published', owner: null,
};

describe('parseBrowseQuery', () => {
  it('defaults to newest, 24 per batch and no cursor', () => {
    for (const query of [{}, { sort: '', limit: '' }]) {
      const q = parseBrowseQuery(query);
      expect(q).toMatchObject({ sort: 'newest', limit: 24 });
      expect(q.after).toBeUndefined();
    }
  });

  it.each(['1', '48'])('accepts limit %s', (limit) => {
    expect(parseBrowseQuery({ limit }).limit).toBe(Number(limit));
  });

  it.each(['0', '49', '1.5', 'x', ' ', '-1', ['1', '2']])('rejects limit %j', (limit) => {
    expect(() => parseBrowseQuery({ limit })).toThrow('Limit must be a whole number from 1 to 48.');
  });

  it.each(['commute', 'oldest', ['newest', 'newest']])('rejects sort %j', (sort) => {
    expect(() => parseBrowseQuery({ sort })).toThrow('Sort must be one of newest, price_asc, price_desc, size_desc.');
  });

  it.each(['destination', 'max_commute_min', 'near', 'max_nearby_m'])('refuses %s', (name) => {
    expect(() => parseBrowseQuery({ [name]: '100' })).toThrow('Browse does not support commute or nearby filters.');
  });

  it('treats blank unsupported params as absent and ignores page and page_size', () => {
    expect(() => parseBrowseQuery({ destination: '', near: '', page: 'x', page_size: '9999' })).not.toThrow();
  });

  it('parses filters as /api/listings does', () => {
    expect(parseBrowseQuery({ housing_type: 'studio,shared_apartment', available_by: '2026-12-05' }).filters).toMatchObject({
      housing_type: ['studio', 'shared_apartment'], available_by: '2026-12-05',
    });
  });

  it.each([
    [{ housing_type: 'castle' }, 'Housing type must be a comma-separated list of: studio, private_apartment, shared_apartment, family_apartment.'],
    [{ min_rent: '5', max_rent: '1' }, 'Min rent must not be greater than max rent.'],
    [{ within_budget: 'yes' }, 'Within budget must be true or false.'],
  ])('keeps the search message for %j', (query, message) => {
    expect(() => parseBrowseQuery(query)).toThrow(message);
  });

  it('decodes a cursor made for the same sort', () => {
    const cursor = encodeBrowseCursor('price_asc', '900', ID);
    expect(parseBrowseQuery({ sort: 'price_asc', cursor }).after).toEqual({ key: '900', id: ID });
  });
});

describe('browse cursor', () => {
  it('is base64url JSON [sort, key, id]', () => {
    expect(JSON.parse(Buffer.from(encodeBrowseCursor('newest', TIME, ID), 'base64url').toString())).toEqual(['newest', TIME, ID]);
  });

  it.each(BROWSE_SORTS)('round-trips for %s', (sort) => {
    expect(decodeBrowseCursor(encodeBrowseCursor(sort, keyFor(sort), ID), sort)).toEqual({ key: keyFor(sort), id: ID });
  });

  it.each([
    ['blank', 'newest', ''],
    ['not base64url', 'newest', 'a+b/='],
    ['not JSON', 'newest', raw('nope')],
    ['not an array', 'newest', raw({ sort: 'newest' })],
    ['two items', 'newest', raw(['newest', TIME])],
    ['four items', 'newest', raw(['newest', TIME, ID, ID])],
    ['a non-string item', 'price_asc', raw(['price_asc', 900, ID])],
    ['bad uuid', 'newest', raw(['newest', TIME, 'abc'])],
    ['bad timestamp', 'newest', raw(['newest', '2026-12-01', ID])],
    ['impossible date', 'newest', raw(['newest', '2026-02-31T10:11:12.123456Z', ID])],
    ['year zero', 'newest', raw(['newest', '0000-01-01T00:00:00.000000Z', ID])],
    ['bad number', 'price_asc', raw(['price_asc', '1e5', ID])],
    ['negative number', 'size_desc', raw(['size_desc', '-1', ID])],
    ['sort mismatch', 'price_desc', raw(['price_asc', '900', ID])],
    ['a repeated param', 'newest', [raw(['newest', TIME, ID])]],
  ] as const)('rejects %s with 400 Invalid cursor.', (_name, sort, cursor) => {
    expect(() => decodeBrowseCursor(cursor, sort)).toThrow(expect.objectContaining({ statusCode: 400, message: 'Invalid cursor.' }));
  });
});

function setup(next: { key: string; id: string } | null = null) {
  const repository = { listPublishedPage: vi.fn().mockResolvedValue({ items: [option], total: 5, next }) };
  const service = new HousingService(repository as never, {} as never, {} as never, {} as never);
  return { repository, service };
}

describe('HousingService.browse', () => {
  it('passes filters, sort, limit and cursor to the repository and encodes the next cursor', async () => {
    const t = setup({ key: '900', id: ID });
    const result = await t.service.browse({ sort: 'price_asc', limit: '7', city: 'Tampere', cursor: encodeBrowseCursor('price_asc', '800', ID) });
    expect(result).toEqual({ items: [option], total: 5, next_cursor: encodeBrowseCursor('price_asc', '900', ID) });
    expect(t.repository.listPublishedPage).toHaveBeenCalledWith(
      expect.objectContaining({ city: 'Tampere', total_below: undefined }),
      { sort: 'price_asc', limit: 7, after: { key: '800', id: ID } },
    );
  });

  it('has a null next_cursor on the last batch', async () => {
    expect((await setup().service.browse({})).next_cursor).toBeNull();
  });

  it('needs a login for within_budget', async () => {
    await expect(setup().service.browse({ within_budget: 'true' })).rejects.toMatchObject({ statusCode: 401, message: 'Log in to filter by budget.' });
  });

  it('is empty for within_budget without a budget', async () => {
    const t = setup();
    expect(await t.service.browse({ within_budget: 'true' }, { budget: undefined })).toEqual({ items: [], next_cursor: null, total: 0 });
    expect(t.repository.listPublishedPage).not.toHaveBeenCalled();
  });

  it('turns a budget into total_below', async () => {
    const t = setup();
    await t.service.browse({ within_budget: 'true' }, { budget: 1000 });
    expect(t.repository.listPublishedPage.mock.calls[0]![0]).toMatchObject({ total_below: 1000 });
  });
});

describe('GET /api/listings/browse', () => {
  function app() {
    const t = setup();
    const auth = {
      authenticate: async (token: string) => {
        if (token !== 'good') throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
        return { id: 'u1', name: 'n', email: 'e', role: 'tenant', created_at: new Date().toISOString() };
      },
    } as never;
    const amountFor = vi.fn().mockResolvedValue(1000);
    const server = express();
    server.use(createHousingRouter(
      new HousingController(t.service, { amountFor } as never),
      createAuthMiddleware(auth), createOptionalAuthMiddleware(auth), t.service,
    ));
    server.use(errorHandler);
    return { server, amountFor, ...t };
  }

  it('is not read as a listing id and serves signed-out callers', async () => {
    const t = app();
    const res = await request(t.server).get('/api/listings/browse').expect(200);
    expect(res.body).toMatchObject({ next_cursor: null, total: 5 });
    expect(res.body.items[0]).toMatchObject({ id: ID, total: 930, budget_status: 'no_budget' });
    expect(t.amountFor).not.toHaveBeenCalled();
  });

  it('adds the signed-in budget status', async () => {
    const res = await request(app().server).get('/api/listings/browse').set('Authorization', 'Bearer good').expect(200);
    expect(res.body.items[0]).toMatchObject({ budget_status: 'within', remaining: 70 });
  });

  it('rejects a bad token and a bad cursor', async () => {
    const t = app();
    await request(t.server).get('/api/listings/browse').set('Authorization', 'Bearer stale').expect(401);
    const res = await request(t.server).get('/api/listings/browse?cursor=nope!').expect(400);
    expect(res.body.error).toBe('Invalid cursor.');
  });

  it('is documented in OpenAPI', () => {
    const get = (openApiDocument.paths['/api/listings/browse'] as Record<string, any>).get;
    expect(get.parameters.map((p: any) => p.name)).toEqual(expect.arrayContaining(['sort', 'limit', 'cursor', 'housing_type']));
    expect(Object.keys(get.responses)).toEqual(expect.arrayContaining(['200', '400', '401']));
  });
});
