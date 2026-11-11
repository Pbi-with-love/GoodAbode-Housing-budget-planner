import express from 'express';
import request from 'supertest';
import { AppError } from '../../../src/shared/errors.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createAuthMiddleware, createOptionalAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { HousingController } from '../../../src/modules/housing/housing.controller.js';
import { createHousingRouter } from '../../../src/modules/housing/housing.routes.js';
import { DestinationService } from '../../../src/modules/destination/destination.service.js';

const option = {
  id: 'opt-1',
  location: { id: 'l', address: 'a', city: 'Tampere', postal_code: '1', country: 'FI', latitude: 61.5, longitude: 23.7 },
  name: 'x', rent: 850, utilities: 60, internet: 20, bedrooms: 1, bathrooms: 1, size_m2: 40,
  description: null, housing_type: 'private_apartment', images: [], amenities: [],
};

function setup() {
  const authenticate = vi.fn(async (token: string) => {
    if (token === 'good') {
      return { id: 'u1', name: 'n', email: 'e', role: 'tenant', created_at: new Date().toISOString() };
    }
    throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
  });
  const stubAuth = { authenticate } as never;
  const amountFor = vi.fn().mockResolvedValue(1000);
  const controller = new HousingController(
    { list: vi.fn().mockResolvedValue([option]) } as never,
    { amountFor } as never,
    new DestinationService(),
  );
  const app = express();
  app.use(express.json());
  app.use(createHousingRouter(controller, createAuthMiddleware(stubAuth), createOptionalAuthMiddleware(stubAuth)));
  app.use(errorHandler);
  return { app, authenticate, amountFor };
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
