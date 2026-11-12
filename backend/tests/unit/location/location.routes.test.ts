import express from 'express';
import request from 'supertest';
import { AppError } from '../../../src/shared/errors.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { LocationController } from '../../../src/modules/location/location.controller.js';
import { createLocationRouter } from '../../../src/modules/location/location.routes.js';

const ID = '11111111-1111-4111-8111-111111111111';
const body = { address: 'a', city: 'Tampere', postal_code: '33100', country: 'FI', latitude: 61.5, longitude: 23.7 };

function setup() {
  const users: Record<string, string> = { tenant: 't1', landlord: 'l1', admin: 'a1' };
  const stubAuth = {
    authenticate: vi.fn(async (token: string) => {
      if (!users[token]) throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
      return { id: users[token], name: 'n', email: 'e', role: token, created_at: new Date().toISOString() };
    }),
  } as never;
  const service = {
    list: vi.fn().mockResolvedValue([]),
    get: vi.fn().mockResolvedValue({ id: ID, ...body }),
    create: vi.fn().mockResolvedValue({ id: ID, ...body }),
    update: vi.fn().mockResolvedValue({ id: ID, ...body }),
    delete: vi.fn().mockResolvedValue(true),
  };
  const app = express();
  app.use(express.json());
  app.use(createLocationRouter(new LocationController(service as never), createAuthMiddleware(stubAuth)));
  app.use(errorHandler);
  return { app, service };
}

describe.each([
  ['post', '/api/locations', 'create', 201],
  ['put', `/api/locations/${ID}`, 'update', 200],
  ['delete', `/api/locations/${ID}`, 'delete', 204],
] as const)('%s %s', (method, url, fn, ok) => {
  it.each([[undefined, 401], ['tenant', 403], ['landlord', 403], ['admin', ok]] as const)('token %s -> %i', async (token, status) => {
    const { app, service } = setup();
    const req = request(app)[method](url);
    if (token) req.set('Authorization', `Bearer ${token}`);
    const res = await req.send(method === 'delete' ? undefined : body);
    expect(res.status).toBe(status);
    expect(service[fn].mock.calls.length).toBe(status === ok ? 1 : 0);
  });
});

it('keeps reads public', async () => {
  const { app } = setup();
  expect((await request(app).get('/api/locations')).status).toBe(200);
  expect((await request(app).get(`/api/locations/${ID}`)).status).toBe(200);
});
