import express from 'express';
import request from 'supertest';
import { vi } from 'vitest';
import { createUserRouter } from '../../../src/modules/user/user.routes.js';
import { UserController } from '../../../src/modules/user/user.controller.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { AppError } from '../../../src/shared/errors.js';
import { openApiDocument } from '../../../src/openapi.js';

const authenticate = (req: any, _res: any, next: any) => {
  if (!req.headers.authorization) throw AppError.unauthorized('x');
  req.user = { id: 'u1', role: req.headers.authorization.replace('Bearer ', '') };
  next();
};

function makeApp() {
  const service = { listingStats: vi.fn().mockResolvedValue({ items: [] }) };
  const app = express();
  app.use(createUserRouter(new UserController(service as never), authenticate as never, authenticate as never));
  app.use(errorHandler);
  return { app, service };
}

describe('GET /api/me/listings/stats', () => {
  it('is 401 without a session', async () => {
    const { app, service } = makeApp();
    await request(app).get('/api/me/listings/stats').expect(401);
    expect(service.listingStats).not.toHaveBeenCalled();
  });

  it('is 403 for tenants', async () => {
    const { app, service } = makeApp();
    await request(app).get('/api/me/listings/stats').set('Authorization', 'Bearer tenant').expect(403);
    expect(service.listingStats).not.toHaveBeenCalled();
  });

  it.each(['landlord', 'admin'])('returns the session user stats for %s, ignoring query input', async (role) => {
    const { app, service } = makeApp();
    const res = await request(app).get('/api/me/listings/stats?owner_id=other').set('Authorization', `Bearer ${role}`).expect(200);
    expect(res.body).toEqual({ items: [] });
    expect(service.listingStats).toHaveBeenCalledWith('u1');
  });

  it('is documented', () => {
    const op = (openApiDocument.paths as Record<string, any>)['/api/me/listings/stats'].get;
    expect(op.security).toEqual([{ bearer_auth: [] }]);
    expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(['200', '401', '403']));
    const item = op.responses['200'].content['application/json'].schema.properties.items.items;
    expect(Object.keys(item.properties)).toEqual(['listing_id', 'saves', 'enquiries', 'unread_enquiries']);
  });
});
