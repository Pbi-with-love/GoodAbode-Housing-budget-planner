import express from 'express';
import request from 'supertest';
import { AppError } from '../../../src/shared/errors.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createOptionalAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { DestinationController } from '../../../src/modules/destination/destination.controller.js';
import { createDestinationRouter } from '../../../src/modules/destination/destination.routes.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';

const ID = '11111111-1111-4111-8111-111111111111';

function setup() {
  const stubAuth = {
    authenticate: vi.fn(async (token: string) => {
      if (token === 'landlord') return { id: 'l1', name: 'n', email: 'e', role: 'landlord', created_at: '' };
      throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
    }),
  } as never;
  const housing = { getVisible: vi.fn() };
  const app = express();
  app.use(createDestinationRouter(
    new DestinationController(new DestinationService(), housing as never),
    createOptionalAuthMiddleware(stubAuth),
  ));
  app.use(errorHandler);
  return { app, housing };
}

describe('GET /api/distance visibility', () => {
  it('surfaces the 404 for a listing the viewer cannot see', async () => {
    const { app, housing } = setup();
    housing.getVisible.mockRejectedValue(AppError.notFound('Housing option was not found.'));
    const res = await request(app).get(`/api/distance?housing_id=${ID}`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('not_found');
  });

  it('passes the signed-in viewer to getVisible', async () => {
    const { app, housing } = setup();
    housing.getVisible.mockResolvedValue({ location: { latitude: 61.5, longitude: 23.8 } });
    const res = await request(app).get(`/api/distance?housing_id=${ID}`).set('Authorization', 'Bearer landlord');
    expect(res.status).toBe(200);
    expect(housing.getVisible).toHaveBeenCalledWith(ID, expect.objectContaining({ id: 'l1' }));
  });

  it('rejects a bad token', async () => {
    const res = await request(setup().app).get(`/api/distance?housing_id=${ID}`).set('Authorization', 'Bearer bad');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('session_invalid');
  });

  it('coordinate requests do not load a listing', async () => {
    const { app, housing } = setup();
    const res = await request(app).get('/api/distance?latitude=61.5&longitude=23.8');
    expect(res.status).toBe(200);
    expect(housing.getVisible).not.toHaveBeenCalled();
  });
});
