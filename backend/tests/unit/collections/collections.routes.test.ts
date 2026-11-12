import express from 'express';
import request from 'supertest';
import { AppError } from '../../../src/shared/errors.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { CollectionsController } from '../../../src/modules/collections/collections.controller.js';
import { createCollectionsRouter } from '../../../src/modules/collections/collections.routes.js';

const id = '11111111-1111-4111-8111-111111111111';
const pageBody = { items: [{ id: 'opt-1' }], page: 1, page_size: 5, total: 1 };

function setup() {
  const authenticate = vi.fn(async (token: string) => {
    if (token === 'good') {
      return { id: 'u1', name: 'n', email: 'e', role: 'tenant', created_at: new Date().toISOString() };
    }
    throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
  });
  const service = { listItems: vi.fn().mockResolvedValue(pageBody) };
  const app = express();
  app.use(express.json());
  app.use(
    createCollectionsRouter(
      new CollectionsController(service as never),
      createAuthMiddleware({ authenticate } as never),
    ),
  );
  app.use(errorHandler);
  return { app, service };
}

describe('GET /api/collections/:id/items', () => {
  it('returns the page body without an options key', async () => {
    const { app, service } = setup();
    const res = await request(app)
      .get(`/api/collections/${id}/items?page_size=5`)
      .set('Authorization', 'Bearer good');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(pageBody);
    expect(res.body).not.toHaveProperty('options');
    expect(service.listItems).toHaveBeenCalledWith('u1', id, expect.objectContaining({ page_size: '5' }));
  });

  it('requires a session', async () => {
    const { app, service } = setup();
    const res = await request(app).get(`/api/collections/${id}/items`);
    expect(res.status).toBe(401);
    expect(service.listItems).not.toHaveBeenCalled();
  });
});
