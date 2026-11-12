import express from 'express';
import request from 'supertest';
import { AppError } from '../../../src/shared/errors.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { FavoritesController } from '../../../src/modules/favorites/favorites.controller.js';
import { createFavoritesRouter } from '../../../src/modules/favorites/favorites.routes.js';

const pageBody = { items: [{ id: 'opt-1' }], page: 2, page_size: 20, total: 21 };

function setup() {
  const authenticate = vi.fn(async (token: string) => {
    if (token === 'good') {
      return { id: 'u1', name: 'n', email: 'e', role: 'tenant', created_at: new Date().toISOString() };
    }
    throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
  });
  const service = { list: vi.fn().mockResolvedValue(pageBody) };
  const app = express();
  app.use(express.json());
  app.use(
    createFavoritesRouter(
      new FavoritesController(service as never),
      createAuthMiddleware({ authenticate } as never),
    ),
  );
  app.use(errorHandler);
  return { app, service };
}

describe('GET /api/favorites', () => {
  it('returns the page body without an options key', async () => {
    const { app, service } = setup();
    const res = await request(app).get('/api/favorites?page=2').set('Authorization', 'Bearer good');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(pageBody);
    expect(res.body).not.toHaveProperty('options');
    expect(service.list).toHaveBeenCalledWith('u1', expect.objectContaining({ page: '2' }));
  });

  it('requires a session', async () => {
    const { app, service } = setup();
    const res = await request(app).get('/api/favorites');
    expect(res.status).toBe(401);
    expect(service.list).not.toHaveBeenCalled();
  });

  it('maps a bad page to 400 with the message', async () => {
    const { app, service } = setup();
    service.list.mockRejectedValue(AppError.badRequest('Page must be a whole number from 1 to 10000.'));
    const res = await request(app).get('/api/favorites?page=0').set('Authorization', 'Bearer good');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Page must be a whole number from 1 to 10000.');
  });
});
