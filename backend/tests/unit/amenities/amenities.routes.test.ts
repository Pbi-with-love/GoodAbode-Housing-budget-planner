import express, { type Request, type Response } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createAmenitiesRouter } from '../../../src/modules/amenities/amenities.routes.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { AppError } from '../../../src/shared/errors.js';

function setup() {
  const handler = (status: number) => vi.fn((_req: Request, res: Response) => { res.status(status).end(); });
  const controller = { list: handler(200), create: handler(201), update: handler(200), delete: handler(204) };
  const authenticate = (req: Request, _res: Response, next: () => void) => {
    const h = req.headers.authorization;
    if (!h) throw AppError.unauthorized('x');
    (req as unknown as { user: unknown }).user = { id: 'u1', role: h.replace('Bearer ', '') };
    next();
  };
  const app = express();
  app.use(express.json());
  app.use(createAmenitiesRouter(controller as never, authenticate as never));
  app.use(errorHandler);
  return { app, controller };
}

const writes = [
  ['post', '/api/amenities', 'create'],
  ['patch', '/api/amenities/x', 'update'],
  ['delete', '/api/amenities/x', 'delete'],
] as const;

describe('amenities routes', () => {
  it.each(writes)('%s without a token -> 401', async (m, url, fn) => {
    const { app, controller } = setup();
    await request(app)[m](url).expect(401);
    expect(controller[fn]).not.toHaveBeenCalled();
  });

  it.each(writes)('%s as non-admin -> 403 forbidden', async (m, url, fn) => {
    const { app, controller } = setup();
    const res = await request(app)[m](url).set('Authorization', 'Bearer landlord').expect(403);
    expect(res.body.code).toBe('forbidden');
    expect(controller[fn]).not.toHaveBeenCalled();
  });

  it.each(writes)('%s as admin reaches the controller', async (m, url, fn) => {
    const { app, controller } = setup();
    await request(app)[m](url).set('Authorization', 'Bearer admin');
    expect(controller[fn]).toHaveBeenCalledTimes(1);
    if (fn !== 'create') expect(controller[fn].mock.calls[0]![0].params.id).toBe('x');
  });

  it('GET stays public', async () => {
    const { app, controller } = setup();
    await request(app).get('/api/amenities').expect(200);
    expect(controller.list).toHaveBeenCalledTimes(1);
  });
});
