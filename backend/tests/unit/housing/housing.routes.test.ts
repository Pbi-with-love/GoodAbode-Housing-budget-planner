import express from 'express';
import request from 'supertest';
import { AppError } from '../../../src/shared/errors.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createAuthMiddleware, createOptionalAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { HousingController } from '../../../src/modules/housing/housing.controller.js';
import { createHousingRouter, V1_DEPRECATION } from '../../../src/modules/housing/housing.routes.js';
import { canView } from '../../../src/modules/housing/housing.model.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';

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

describe('GET /api/housing-option optional auth', () => {
  it('serves anonymous requests without authenticating', async () => {
    const { app, authenticate } = setup();
    const res = await request(app).get('/api/housing-option');
    expect(res.status).toBe(200);
    expect(authenticate).not.toHaveBeenCalled();
    expect(res.body.options[0].budget_status).toBe('no_budget');
  });

  it('rejects an invalid token with session_invalid', async () => {
    const res = await request(setup().app).get('/api/housing-option').set('Authorization', 'Bearer bad');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('session_invalid');
  });

  it("uses the signed-in user's budget", async () => {
    const { app, amountFor } = setup();
    const res = await request(app).get('/api/housing-option').set('Authorization', 'Bearer good');
    expect(res.status).toBe(200);
    expect(amountFor).toHaveBeenCalledWith('u1');
  });

  it('ignores ?user_id without a token', async () => {
    const { app, amountFor } = setup();
    const res = await request(app).get('/api/housing-option?user_id=22222222-2222-4222-8222-222222222222');
    expect(res.status).toBe(200);
    expect(amountFor).not.toHaveBeenCalled();
  });
});

describe('GET /api/housing-option visibility', () => {
  const owner = (id: string) => ({ id, name: 'n', avatar_url: null, listing_count: 1 });
  const pub = { ...option, id: 'p' };
  const draftL1 = { ...option, id: 'd1', status: 'draft', owner: owner('l1') };
  const draftL2 = { ...option, id: 'd2', status: 'draft', owner: owner('l2') };

  it.each([[undefined, 1], ['landlord', 2], ['admin', 3]] as const)('token %s sees %i options', async (token, count) => {
    const { app, service } = setup();
    service.list.mockResolvedValue([pub, draftL1, draftL2]);
    const req = request(app).get('/api/housing-option');
    if (token) req.set('Authorization', `Bearer ${token}`);
    const res = await req;
    expect(res.body.options).toHaveLength(count);
  });

  it('?id= goes through getVisible with the viewer and surfaces its 404', async () => {
    const { app, service } = setup();
    service.getVisible.mockRejectedValue(AppError.notFound('Housing option was not found.'));
    const res = await request(app).get(`/api/housing-option?id=${'11111111-1111-4111-8111-111111111111'}`).set('Authorization', 'Bearer other');
    expect(res.status).toBe(404);
    expect(service.getVisible).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      expect.objectContaining({ id: 'l2' }),
    );
  });
});

const ID = '11111111-1111-4111-8111-111111111111';
const putBody = { ...option, id: ID, location: undefined, location_id: undefined, address: 'a' };

describe('POST /api/housing-option', () => {
  it.each([[undefined, 401], ['tenant', 403], ['landlord', 201], ['admin', 201]] as const)('token %s -> %i', async (token, status) => {
    const { app, service } = setup();
    const req = request(app).post('/api/housing-option');
    if (token) req.set('Authorization', `Bearer ${token}`);
    const res = await req.send({ x: 1 });
    expect(res.status).toBe(status);
    if (status === 201) expect(service.create).toHaveBeenCalledWith({ x: 1 }, token === 'admin' ? 'a1' : 'l1');
    else expect(service.create).not.toHaveBeenCalled();
  });
});

describe.each([
  ['put', '/api/housing-option', 'update', 200],
  ['delete', `/api/housing-option?id=${ID}`, 'delete', 204],
] as const)('%s /api/housing-option', (method, url, fn, ok) => {
  const run = async (token: string | undefined, status: string) => {
    const t = setup();
    t.housing.get.mockResolvedValue({ ...option, id: ID, owner: { id: 'l1' }, status });
    const req = request(t.app)[method](url);
    if (token) req.set('Authorization', `Bearer ${token}`);
    const res = await req.send(method === 'put' ? putBody : undefined);
    return { res, ...t };
  };

  it('401 without token', async () => {
    const { res, service } = await run(undefined, 'published');
    expect(res.status).toBe(401);
    expect(service[fn].mock.calls.length).toBe(0);
  });
  it('403 for a tenant without loading the listing', async () => {
    const { res, service, housing } = await run('tenant', 'published');
    expect(res.status).toBe(403);
    expect(housing.get).not.toHaveBeenCalled();
    expect(service[fn].mock.calls.length).toBe(0);
  });
  it('403 for a non-owner on a published listing', async () => {
    const { res, service } = await run('other', 'published');
    expect(res.status).toBe(403);
    expect(service[fn].mock.calls.length).toBe(0);
  });
  it('404 for a non-owner on a draft', async () => {
    const { res, service } = await run('other', 'draft');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('not_found');
    expect(service[fn].mock.calls.length).toBe(0);
  });
  it.each(['landlord', 'admin'])('%s succeeds', async (token) => {
    const { res, service } = await run(token, 'draft');
    expect(res.status).toBe(ok);
    expect(service[fn].mock.calls.length).toBe(1);
  });
});

describe('v1 /api/housing-option deprecation', () => {
  const owned = (t: ReturnType<typeof setup>) =>
    t.housing.get.mockResolvedValue({ ...option, id: ID, owner: { id: 'l1' }, status: 'draft' });

  it('GET list and GET ?id= carry the header and keep { options }', async () => {
    expect(V1_DEPRECATION).toBe('@1794441600');
    for (const url of ['/api/housing-option', `/api/housing-option?id=${ID}`]) {
      const res = await request(setup().app).get(url);
      expect(res.status).toBe(200);
      expect(res.headers.deprecation).toBe(V1_DEPRECATION);
      expect(Array.isArray(res.body.options)).toBe(true);
      expect(res.body.items).toBeUndefined();
      expect(res.body.page).toBeUndefined();
    }
  });

  it('POST 201, PUT 200 and DELETE 204 carry the header', async () => {
    const post = await request(setup().app).post('/api/housing-option').set('Authorization', 'Bearer landlord').send({ x: 1 });
    expect(post.status).toBe(201);
    expect(post.headers.deprecation).toBe(V1_DEPRECATION);
    expect(post.body.options).toHaveLength(1);

    const tp = setup(); owned(tp);
    const put = await request(tp.app).put('/api/housing-option').set('Authorization', 'Bearer landlord').send(putBody);
    expect(put.status).toBe(200);
    expect(put.headers.deprecation).toBe(V1_DEPRECATION);
    expect(put.body.options).toHaveLength(1);

    const td = setup(); owned(td);
    const del = await request(td.app).delete(`/api/housing-option?id=${ID}`).set('Authorization', 'Bearer landlord');
    expect(del.status).toBe(204);
    expect(del.headers.deprecation).toBe(V1_DEPRECATION);
  });

  it('error responses carry the header', async () => {
    const t = setup();
    t.service.getVisible.mockRejectedValue(AppError.notFound('Housing option was not found.'));
    const cases = [
      [request(setup().app).post('/api/housing-option').send({ x: 1 }), 401],
      [request(setup().app).post('/api/housing-option').set('Authorization', 'Bearer tenant').send({ x: 1 }), 403],
      [request(setup().app).get('/api/housing-option').set('Authorization', 'Bearer bad'), 401],
      [request(t.app).get(`/api/housing-option?id=${ID}`), 404],
    ] as const;
    for (const [req, status] of cases) {
      const res = await req;
      expect(res.status).toBe(status);
      expect(res.headers.deprecation).toBe(V1_DEPRECATION);
    }
  });

  it('/api/listings responses have no Deprecation header', async () => {
    for (const url of ['/api/listings', `/api/listings/${ID}`]) {
      const res = await request(setup().app).get(url);
      expect(res.status).toBe(200);
      expect(res.headers.deprecation).toBeUndefined();
    }
  });
});

describe('/api/listings', () => {
  const owner = { id: 'l1', name: 'n', avatar_url: null, listing_count: 1 };
  const draft = { ...option, id: ID, status: 'draft', owner };

  function withListing(current: Record<string, unknown>) {
    const t = setup();
    t.service.getVisible.mockImplementation(async (_id: string, v: never) => {
      if (!canView(current as never, v)) throw AppError.notFound('Housing option was not found.');
      return current;
    });
    return t;
  }
  const get = (t: ReturnType<typeof setup>, token?: string, url = `/api/listings/${ID}`) => {
    const req = request(t.app).get(url);
    if (token) req.set('Authorization', `Bearer ${token}`);
    return req;
  };

  describe('GET /api/listings', () => {
    it('serves a page to anonymous callers', async () => {
      const t = setup();
      const res = await request(t.app).get('/api/listings?sort=price_asc');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ page: 1, page_size: 20, total: 1 });
      expect(res.body.options).toBeUndefined();
      expect(res.body.items[0].budget_status).toBe('no_budget');
      expect(t.service.search).toHaveBeenCalledWith(expect.objectContaining({ sort: 'price_asc' }), undefined);
      expect(t.amountFor).not.toHaveBeenCalled();
    });

    it('uses the signed-in budget and rejects a bad token', async () => {
      const t = setup();
      expect((await get(t, 'good', '/api/listings')).status).toBe(200);
      expect(t.amountFor).toHaveBeenCalledWith('u1');
      const bad = await get(setup(), 'bad', '/api/listings');
      expect(bad.status).toBe(401);
      expect(bad.body.code).toBe('session_invalid');
    });

    it('passes the session budget to search with a single lookup', async () => {
      const t = setup();
      await get(t, 'good', '/api/listings');
      expect(t.service.search).toHaveBeenCalledWith(expect.anything(), { budget: 1000 });
      expect(t.amountFor).toHaveBeenCalledTimes(1);
    });

    it('keeps commute and sets budget_status', async () => {
      const t = setup();
      t.service.search.mockResolvedValue({ items: [{ ...option, commute: { distance_km: 1 } }], page: 1, page_size: 20, total: 1 });
      const res = await get(t, 'good', '/api/listings?destination=tamk-main');
      expect(res.body.items[0].commute).toEqual({ distance_km: 1 });
      expect(res.body.items[0].budget_status).toBe('within');
    });

    it.each([
      [AppError.unauthorized('Log in to filter by budget.'), 401],
      [AppError.notFound('Destination was not found.'), 404],
    ])('passes through %s', async (err, status) => {
      const t = setup();
      t.service.search.mockRejectedValue(err);
      expect((await get(t, undefined, '/api/listings')).status).toBe(status);
    });

    it('returns the service 400 message', async () => {
      const t = setup();
      t.service.search.mockRejectedValue(AppError.badRequest('Page size must be a whole number from 1 to 100.'));
      const res = await get(t, undefined, '/api/listings?page_size=101');
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Page size must be a whole number from 1 to 100.');
    });

    it('does not clash with /api/listings/:id', async () => {
      const t = setup();
      const res = await get(t);
      expect(res.status).toBe(200);
      expect(t.service.getVisible).toHaveBeenCalled();
      expect(t.service.search).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/listings/:id', () => {
    it('serves a published listing to anonymous as a bare object', async () => {
      const res = await get(withListing({ ...option, id: ID }));
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: ID, status: 'published', budget_status: 'no_budget' });
      expect(res.body.options).toBeUndefined();
    });

    it.each([[undefined], ['tenant'], ['other']])('hides a draft from %s', async (token) => {
      const res = await get(withListing(draft), token);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('not_found');
    });

    it('shows a draft to its owner and an archived listing to an admin', async () => {
      expect((await get(withListing(draft), 'landlord')).status).toBe(200);
      expect((await get(withListing({ ...draft, status: 'archived' }), 'admin')).status).toBe(200);
    });

    it('401 for a bad token', async () => {
      const res = await get(withListing(draft), 'bad');
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('session_invalid');
    });

    it('400 for a non-uuid id', async () => {
      const res = await get(withListing(draft), undefined, '/api/listings/not-a-uuid');
      expect(res.status).toBe(400);
      expect(res.body.message ?? res.body.error).toContain('Housing ID must be a valid UUID.');
    });
  });

  describe('POST /api/listings', () => {
    it.each([[undefined, 401], ['tenant', 403], ['landlord', 201], ['admin', 201]] as const)('token %s -> %i', async (token, status) => {
      const { app, service } = setup();
      const req = request(app).post('/api/listings');
      if (token) req.set('Authorization', `Bearer ${token}`);
      const res = await req.send({ x: 1 });
      expect(res.status).toBe(status);
      if (status === 201) {
        expect(service.createListing).toHaveBeenCalledWith({ x: 1 }, token === 'admin' ? 'a1' : 'l1');
        expect(res.body.id).toBe(option.id);
        expect(res.body.options).toBeUndefined();
      } else expect(service.createListing).not.toHaveBeenCalled();
    });
  });

  describe.each([['patch', 'patch', 200], ['delete', 'delete', 204]] as const)('%s /api/listings/:id', (method, fn, ok) => {
    const run = async (token: string | undefined, status: string) => {
      const t = setup();
      t.housing.get.mockResolvedValue({ ...option, id: ID, owner: { id: 'l1' }, status });
      const req = request(t.app)[method](`/api/listings/${ID}`);
      if (token) req.set('Authorization', `Bearer ${token}`);
      const res = await req.send(method === 'patch' ? { rent: 900 } : undefined);
      return { res, ...t };
    };

    it('401 without token', async () => {
      const { res, service } = await run(undefined, 'published');
      expect(res.status).toBe(401);
      expect(service[fn]).not.toHaveBeenCalled();
    });
    it('403 for a tenant without loading the listing', async () => {
      const { res, service, housing } = await run('tenant', 'published');
      expect(res.status).toBe(403);
      expect(housing.get).not.toHaveBeenCalled();
      expect(service[fn]).not.toHaveBeenCalled();
    });
    it('403 for a non-owner on a published listing', async () => {
      const { res, service } = await run('other', 'published');
      expect(res.status).toBe(403);
      expect(service[fn]).not.toHaveBeenCalled();
    });
    it('404 for a non-owner on a draft', async () => {
      const { res, service } = await run('other', 'draft');
      expect(res.status).toBe(404);
      expect(service[fn]).not.toHaveBeenCalled();
    });
    it.each(['landlord', 'admin'])('%s succeeds', async (token) => {
      const { res, service } = await run(token, 'draft');
      expect(res.status).toBe(ok);
      expect(service[fn]).toHaveBeenCalledWith(...(method === 'patch' ? [ID, { rent: 900 }] : [ID]));
      if (method === 'patch') {
        expect(res.body.id).toBeDefined();
        expect(res.body.options).toBeUndefined();
      }
    });
  });

  it('DELETE 404s when nothing was deleted', async () => {
    const t = setup();
    t.housing.get.mockResolvedValue({ ...option, id: ID, owner: { id: 'l1' }, status: 'draft' });
    t.service.delete.mockResolvedValue(false);
    const res = await request(t.app).delete(`/api/listings/${ID}`).set('Authorization', 'Bearer landlord');
    expect(res.status).toBe(404);
  });
});
