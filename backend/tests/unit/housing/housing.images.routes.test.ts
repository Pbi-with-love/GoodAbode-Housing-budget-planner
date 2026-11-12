import express from 'express';
import request from 'supertest';
import { vi } from 'vitest';
import { AppError } from '../../../src/shared/errors.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createAuthMiddleware, createOptionalAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { HousingController } from '../../../src/modules/housing/housing.controller.js';
import { createHousingRouter } from '../../../src/modules/housing/housing.routes.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';

const ID = '11111111-1111-4111-8111-111111111111';
const IMG = '22222222-2222-4222-8222-222222222222';
const listing = { id: ID, owner: { id: 'l1' }, status: 'draft', images: [] };

function setup() {
  const users: Record<string, [string, string]> = {
    tenant: ['t1', 'tenant'], landlord: ['l1', 'landlord'], other: ['l2', 'landlord'], admin: ['a1', 'admin'],
  };
  const authenticate = vi.fn(async (token: string) => {
    if (users[token]) return { id: users[token][0], name: 'n', email: 'e', role: users[token][1], created_at: '' };
    throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
  });
  const stubAuth = { authenticate } as never;
  const service = {
    uploadImage: vi.fn().mockResolvedValue({ id: IMG }),
    deleteImage: vi.fn().mockResolvedValue(undefined),
    reorderImages: vi.fn().mockResolvedValue([{ id: IMG }]),
  };
  const housing = { get: vi.fn() };
  const controller = new HousingController(service as never, {} as never, new DestinationService());
  const app = express();
  app.use(express.json());
  app.use(createHousingRouter(controller, createAuthMiddleware(stubAuth), createOptionalAuthMiddleware(stubAuth), housing as never));
  app.use(errorHandler);
  return { app, service, housing };
}

const endpoints = [
  ['upload', 'post', `/api/listings/${ID}/images`, 201, 'uploadImage'],
  ['delete', 'delete', `/api/listings/${ID}/images/${IMG}`, 204, 'deleteImage'],
  ['reorder', 'put', `/api/listings/${ID}/images/order`, 200, 'reorderImages'],
] as const;

describe.each(endpoints)('image %s', (_n, method, url, okStatus, fn) => {
  const run = async (token: string | undefined, status = 'draft') => {
    const t = setup();
    t.housing.get.mockResolvedValue({ ...listing, status });
    let req = request(t.app)[method](url);
    if (token) req = req.set('Authorization', `Bearer ${token}`);
    if (method === 'post') req = req.attach('file', Buffer.from('x'), 'a.jpg');
    if (method === 'put') req = req.send({ image_ids: [IMG] });
    return { res: await req, ...t };
  };

  it('401 without token', async () => {
    const { res, service } = await run(undefined);
    expect(res.status).toBe(401);
    expect(service[fn]).not.toHaveBeenCalled();
  });
  it('403 for a tenant without loading the listing', async () => {
    const { res, service, housing } = await run('tenant');
    expect(res.status).toBe(403);
    expect(housing.get).not.toHaveBeenCalled();
    expect(service[fn]).not.toHaveBeenCalled();
  });
  it('403 for another landlord on a published listing', async () => {
    const { res, service } = await run('other', 'published');
    expect(res.status).toBe(403);
    expect(service[fn]).not.toHaveBeenCalled();
  });
  it('404 for another landlord on a draft', async () => {
    expect((await run('other', 'draft')).res.status).toBe(404);
  });
  it.each(['landlord', 'admin'])('%s passes', async (token) => {
    expect((await run(token)).res.status).toBe(okStatus);
  });
  it.each(['draft', 'published', 'rented', 'archived'])('owner passes on %s', async (status) => {
    expect((await run('landlord', status)).res.status).toBe(okStatus);
  });
});

describe('image endpoint arguments', () => {
  it('upload passes the file bytes', async () => {
    const t = setup();
    t.housing.get.mockResolvedValue(listing);
    await request(t.app).post(`/api/listings/${ID}/images`).set('Authorization', 'Bearer landlord').attach('file', Buffer.from('abc'), 'a.jpg');
    const [id, buf] = t.service.uploadImage.mock.calls[0]!;
    expect(id).toBe(ID);
    expect((buf as Buffer).toString()).toBe('abc');
  });
  it('upload passes undefined without a file field or multipart body', async () => {
    const t = setup();
    t.housing.get.mockResolvedValue(listing);
    await request(t.app).post(`/api/listings/${ID}/images`).set('Authorization', 'Bearer landlord').attach('other', Buffer.from('abc'), 'a.jpg');
    await request(t.app).post(`/api/listings/${ID}/images`).set('Authorization', 'Bearer landlord').send({ a: 1 });
    expect(t.service.uploadImage.mock.calls).toEqual([[ID, undefined], [ID, undefined]]);
  });
  it('delete passes (id, imageId) and reorder passes (id, body)', async () => {
    const t = setup();
    t.housing.get.mockResolvedValue(listing);
    await request(t.app).delete(`/api/listings/${ID}/images/${IMG}`).set('Authorization', 'Bearer landlord');
    await request(t.app).put(`/api/listings/${ID}/images/order`).set('Authorization', 'Bearer landlord').send({ image_ids: [IMG] });
    expect(t.service.deleteImage).toHaveBeenCalledWith(ID, IMG);
    expect(t.service.reorderImages).toHaveBeenCalledWith(ID, { image_ids: [IMG] });
  });
  it('reorder returns the array', async () => {
    const t = setup();
    t.housing.get.mockResolvedValue(listing);
    const res = await request(t.app).put(`/api/listings/${ID}/images/order`).set('Authorization', 'Bearer landlord').send({ image_ids: [IMG] });
    expect(res.body).toEqual([{ id: IMG }]);
  });
});
