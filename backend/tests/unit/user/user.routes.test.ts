import express from 'express';
import request from 'supertest';
import { vi } from 'vitest';
import { createUserRouter } from '../../../src/modules/user/user.routes.js';
import { UserController } from '../../../src/modules/user/user.controller.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { AppError } from '../../../src/shared/errors.js';

const UID = '123e4567-e89b-42d3-a456-426614174000';
const user = (req: any, h: string) => { req.user = { id: 'u1', role: h.replace('Bearer ', '') }; };
const authenticate = (req: any, _res: any, next: any) => {
  if (!req.headers.authorization) throw AppError.unauthorized('x');
  user(req, req.headers.authorization);
  next();
};
const optionalAuth = (req: any, _res: any, next: any) => {
  if (req.headers.authorization) user(req, req.headers.authorization);
  next();
};

function makeApp() {
  const service = {
    getPublic: vi.fn().mockResolvedValue({ id: UID, name: 'A', avatar_url: null, listing_count: 0 }),
    listingsOf: vi.fn().mockResolvedValue({ items: [], page: 1, page_size: 20, total: 0 }),
    myListings: vi.fn().mockResolvedValue({ items: [], page: 1, page_size: 20, total: 0 }),
  };
  const app = express();
  app.use(createUserRouter(new UserController(service as never), authenticate as never, optionalAuth as never));
  app.use(errorHandler);
  return { app, service };
}

describe('user routes', () => {
  it('GET /api/users/:id returns the profile', async () => {
    const { app, service } = makeApp();
    const res = await request(app).get(`/api/users/${UID}`).expect(200);
    expect(res.body.id).toBe(UID);
    expect(service.getPublic).toHaveBeenCalledWith(UID);
  });

  it('GET /api/users/not-a-uuid is 400 without calling the service', async () => {
    const { app, service } = makeApp();
    await request(app).get('/api/users/not-a-uuid').expect(400);
    await request(app).get('/api/users/not-a-uuid/listings').expect(400);
    expect(service.getPublic).not.toHaveBeenCalled();
    expect(service.listingsOf).not.toHaveBeenCalled();
  });

  it('maps user_not_found to 404', async () => {
    const { app, service } = makeApp();
    service.getPublic.mockRejectedValue(AppError.notFound('User was not found.', 'user_not_found'));
    const res = await request(app).get(`/api/users/${UID}`).expect(404);
    expect(res.body.code).toBe('user_not_found');
  });

  it('listings anonymous passes no viewer', async () => {
    const { app, service } = makeApp();
    await request(app).get(`/api/users/${UID}/listings?page=2`).expect(200);
    expect(service.listingsOf).toHaveBeenCalledWith(UID, { page: '2' }, undefined);
  });

  it('listings passes the session viewer', async () => {
    const { app, service } = makeApp();
    await request(app).get(`/api/users/${UID}/listings`).set('Authorization', 'Bearer tenant').expect(200);
    expect(service.listingsOf).toHaveBeenCalledWith(UID, {}, 'u1');
  });

  it('my listings: 401 without token', async () => {
    const { app, service } = makeApp();
    await request(app).get('/api/me/listings').expect(401);
    expect(service.myListings).not.toHaveBeenCalled();
  });

  it('my listings: 403 for tenant', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/me/listings').set('Authorization', 'Bearer tenant').expect(403);
    expect(res.body.code).toBe('forbidden');
  });

  it.each(['landlord', 'admin'])('my listings: 200 for %s and not captured by :id', async (role) => {
    const { app, service } = makeApp();
    await request(app).get('/api/me/listings?status=draft').set('Authorization', `Bearer ${role}`).expect(200);
    expect(service.myListings).toHaveBeenCalledWith('u1', { status: 'draft' });
    expect(service.getPublic).not.toHaveBeenCalled();
  });
});
